/**
 * Atualização do cartão único das perguntas do Desafio do Bardo.
 * Preserve a referência persistida e a serialização para não duplicar mensagens.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { createHash } from 'node:crypto';
import { activityCard } from './activities-cards.js';
import { activityFunctionEnabled } from './panel-settings.js';
import { ensure } from './activities-core.js';

// Um único cartão de perguntas por canal. Os registros das rodadas continuam separados.
export async function publishQuizCard(s, record) {
  const channelId = record.canal || s.cfg.canais.quiz;
  ensure(channelId, 'Configure o canal de perguntas do quiz pelo painel.');
  return s.lock('cartao-quiz:' + channelId, async () => {
    record.canal ||= channelId;
    const rounds = () =>
      Object.values(s.data.registros)
        .filter((r) => r.tipo === 'quiz' && r.guildId === s.config.guildId && r.canal === channelId)
        .sort((a, b) => b.criado - a.criado || Number(b.id) - Number(a.id));
    const latest = () => rounds()[0]?.id === record.id;
    const enabled = () => !s.stopped && activityFunctionEnabled(s.config, 'quiz');
    if (!enabled()) return null;
    if (!latest()) {
      record.sujo = false;
      s.save();
      return null;
    }
    const channel = await s.channel('quiz', null, channelId);
    const cards = (s.data.quizCartoes ??= {});
    if (!cards[channelId]) {
      const previous = rounds().find((r) => r.mensagem);
      cards[channelId] = { mensagem: previous?.mensagem ?? null, geracao: 0 };
      s.save();
    }
    const card = cards[channelId];
    let message = null;
    if (card.mensagem) {
      try {
        message = await channel.messages.fetch(card.mensagem);
      } catch (error) {
        if (error.code !== 10008) throw error;
        card.mensagem = null;
        card.geracao = (card.geracao ?? 0) + 1;
        s.save();
      }
      if (message)
        ensure(
          message.author?.id === s.client.user.id,
          'A mensagem salva do quiz não pertence ao Taverneiro.',
        );
    }
    if (!enabled() || !latest()) {
      if (!latest()) {
        record.sujo = false;
        s.save();
      }
      return null;
    }
    const version = () =>
      JSON.stringify(
        Object.fromEntries(
          Object.entries(record).filter(
            ([key]) => !['sujo', 'mensagem', 'canal', 'publicacao'].includes(key),
          ),
        ),
      );
    const before = version(),
      payload = activityCard(record);
    if (message) await message.edit(payload);
    else {
      const nonce = String(
        BigInt(
          '0x' +
            createHash('sha256')
              .update(`pergunta-quiz:${s.config.guildId}:${channelId}:${card.geracao}`)
              .digest('hex')
              .slice(0, 15),
        ),
      );
      message = await channel.send({ ...payload, nonce, enforceNonce: true });
    }
    Object.assign(card, { mensagem: message.id, registro: record.id });
    record.canal = channelId;
    record.mensagem = message.id;
    record.sujo = version() !== before;
    s.save();
    return (
      message.url ?? `https://discord.com/channels/${s.config.guildId}/${channelId}/${message.id}`
    );
  });
}

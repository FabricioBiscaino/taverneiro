import { messageText } from './message-templates.js';
/**
 * Publicação e atualização do ranking mensal do quiz junto ao XP.
 * Canal e intervalo ficam no painel; preserve a referência da mensagem e o controle de atualização.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cardTextVersion } from './card-text.js';
import { createHash } from 'node:crypto';
import { xpMonth } from './xp.js';
import { renderQuizRanking, QUIZ_CARD_VERSION } from './quiz-images.js';
import { activityFunctionEnabled } from './panel-settings.js';

// Um único quadro persistido, independente das mensagens de perguntas e do quadro de XP.
export async function updateQuizRanking(s, { render = renderQuizRanking } = {}) {
  const enabled = () =>
    !s.stopped &&
    activityFunctionEnabled(s.config, 'quiz') &&
    s.cfg.quiz.rankingAutomatico !== false &&
    !!s.config.canais?.ranking;
  if (!enabled()) return false;
  const now = s.now(),
    channelId = s.config.canais.ranking;
  const board = (s.data.quizRanking ??= {});
  const visualPending = board.versaoVisual !== QUIZ_CARD_VERSION;
  // A primeira tentativa de migração não espera o prazo salvo pela versão anterior.
  // Em caso de falha, as próximas tentativas respeitam o intervalo normal.
  if (
    board.proxima > now &&
    board.canalId === channelId &&
    !(visualPending && board.tentativaVisual !== QUIZ_CARD_VERSION)
  )
    return false;
  const interval = Math.max(1, Math.min(60, s.cfg.quiz.rankingIntervaloMinutos ?? 5)) * 60000;
  if (board.canalId !== channelId)
    Object.assign(board, {
      canalId: channelId,
      mensagemId: null,
      hash: null,
      sequencia: 0,
      criado: now,
    });
  board.proxima = now + interval;
  board.tentativaVisual = QUIZ_CARD_VERSION;
  s.save();
  try {
    const channel = await s.client.channels.fetch(channelId);
    if (!channel?.isTextBased() || channel.type !== 0 || channel.guildId !== s.config.guildId)
      throw new Error('Configure um canal de texto acessível no ranking de XP.');
    const guild = channel.guild ?? s.client.guilds.cache.get(s.config.guildId);
    const mes = xpMonth(now);
    const scores = Object.entries(s.data.quizPontos[mes] ?? {})
      .filter(([, score]) => Number.isSafeInteger(score) && score > 0)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    const rows = [];
    for (const [id, pontos] of scores.slice(0, 10)) {
      const member =
        guild.members.cache.get(id) ??
        (await guild.members.fetch(id).catch((error) => {
          if (error.code !== 10007 && error.code !== 10013) throw error;
          return null;
        }));
      rows.push({
        id,
        nome: member?.displayName ?? member?.user?.username ?? `Aventureiro ${id.slice(-4)}`,
        avatar: member?.displayAvatarURL?.({ extension: 'png', size: 128 }),
        total: pontos,
      });
    }
    const hash = createHash('sha256')
      .update(JSON.stringify([QUIZ_CARD_VERSION, cardTextVersion(), mes, scores, rows]))
      .digest('hex');
    const valid = () =>
      enabled() && s.config.canais.ranking === channelId && xpMonth(s.now()) === mes;
    if (!valid()) return false;
    let message = null;
    if (board.mensagemId) {
      try {
        message = await channel.messages.fetch(board.mensagemId);
      } catch (error) {
        if (error.code !== 10008) throw error;
        board.mensagemId = null;
        board.hash = null;
        board.sequencia = (board.sequencia ?? 0) + 1;
        s.save();
      }
      if (message && message.author?.id !== s.client.user.id)
        throw new Error('A mensagem do ranking não pertence ao Taverneiro.');
    }
    if (message && board.hash === hash && !visualPending) return false;
    const image = await render({ rows, tipo: 'quiz', mes, total: scores.length, now });
    if (!valid()) return false;
    const payload = {
      content: messageText(
        'ranking_quiz_texto',
        `🧩 **Desafio do Bardo — ranking mensal** · ${mes.split('-').reverse().join('/')}\nConfira os 10 maiores pontuadores da temporada. Use \`/quiz ranking\` na central para consultar a classificação. Os pontos do quiz são separados do XP. A temporada segue o horário de Brasília.`,
      ),
      files: [{ attachment: image, name: 'ranking-quiz.png' }],
      allowedMentions: { parse: [] },
    };
    if (message) await message.edit({ ...payload, attachments: [] });
    else {
      const nonce = String(
        BigInt(
          '0x' +
            createHash('sha256')
              .update(
                `quiz-ranking:${s.config.guildId}:${channelId}:${board.criado ?? 0}:${board.sequencia ?? 0}`,
              )
              .digest('hex')
              .slice(0, 15),
        ),
      );
      message = await channel.send({ ...payload, nonce, enforceNonce: true });
    }
    Object.assign(board, {
      mensagemId: message.id,
      mes,
      hash,
      versaoVisual: QUIZ_CARD_VERSION,
      atualizado: now,
    });
    s.save();
    return true;
  } catch (error) {
    s.recordFailure('ranking_quiz', error);
    return false;
  }
}

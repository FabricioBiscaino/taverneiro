import { nextPublicCode, publicCode } from '../activity-codes.js';
/**
 * Comando /destaque: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, num, code } from '../command-builders.js';
import { ensure, weekKey } from '../activities-core.js';
import { activityCard, plain, mention } from '../activities-cards.js';
import { statusLabel } from '../card-text.js';
import {
  downloadHighlight,
  saveHighlight,
  highlightPreview,
  publishHighlightFile,
  discardHighlightFile,
} from '../highlight-media.js';

export const data = cmd('destaque', 'Envie clipes e participe dos Destaques da Semana.');
sub(data, 'enviar', 'Envie um clipe ou captura para revisão da equipe.', (s) =>
  str(
    str(s, 'descricao', 'Descreva seu clipe ou captura', true, 200),
    'url',
    'Link do YouTube, Twitch, Steam ou Discord; use link OU anexo',
    false,
    500,
  ).addAttachmentOption((o) =>
    o.setName('anexo').setDescription('Print, imagem ou vídeo de até 8 MiB; use anexo OU link'),
  ),
);
sub(data, 'pendentes', 'Equipe: confira os envios aguardando revisão.', (s) =>
  str(s, 'codigo', 'Código do envio para visualizar o anexo em privado', false, 16),
);
sub(data, 'aprovar', 'Equipe: aprove um envio para a próxima votação.', code);
sub(data, 'recusar', 'Equipe: recuse um envio com motivo.', (s) =>
  str(code(s), 'motivo', 'Motivo da recusa', true, 300),
);
sub(data, 'abrir', 'Equipe: abra a votação dos destaques aprovados.', (s) =>
  num(s, 'horas', 'Duração da votação em horas; padrão 48', 1, 168, false),
);
sub(data, 'ver', 'Veja a edição e a votação da semana.');

export const activity = true;

export async function openHighlights(s, creator, duration = 48 * 3600000) {
  return s.lock('novos-destaques', async () => {
    const week = weekKey(s.now());
    ensure(
      !Object.values(s.data.registros).some(
        (r) => r.tipo === 'destaques' && (r.status === 'aberto' || r.semana === week),
      ),
      'A edição desta semana já foi aberta. Novos envios ficam para a próxima.',
    );
    const clips = Object.values(s.data.clipes)
      .filter((c) => c.status === 'aprovado' && c.semana <= week)
      .slice(0, 10);
    ensure(clips.length >= 2, 'Aprove pelo menos dois destaques antes de abrir a votação.');
    await s.channel('destaques');
    for (const clip of clips) await publishHighlightFile(s, clip);
    const r = s.record('destaques', {
      criador: creator,
      pergunta: 'Qual foi o melhor momento da Taverna?',
      semana: week,
      opcoes: clips.map((c, botao) => ({
        id: c.id,
        titulo: c.descricao,
        url: c.url,
        midia: !!c.anexo,
        autor: c.criador,
        botao,
      })),
      votos: {},
      duracao: duration,
      encerra: s.now() + duration,
    });
    for (const clip of clips) clip.status = 'em_votacao';
    s.save();
    return s.publish(r);
  });
}

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  if (sub === 'enviar') {
    s.quota(s.data.clipes, i.user.id, 3, (c) => ['pendente', 'aprovado'].includes(c.status));
    const attachment = o.getAttachment?.('anexo'),
      link = o.getString('url');
    ensure(
      !!attachment !== !!link,
      'Envie um anexo OU um link. Preencha apenas uma dessas opções, junto com a descrição.',
    );
    let url = null,
      media = null;
    if (attachment) media = await downloadHighlight(attachment);
    else {
      try {
        url = new URL(link);
      } catch {
        ensure(false, 'Esse link não é válido. Use um link HTTPS ou selecione um anexo.');
      }
      ensure(
        url.protocol === 'https:' &&
          !url.username &&
          !url.password &&
          !url.port &&
          [
            'youtube.com',
            'www.youtube.com',
            'youtu.be',
            'twitch.tv',
            'www.twitch.tv',
            'clips.twitch.tv',
            'cdn.discordapp.com',
            'media.discordapp.net',
            'steamcommunity.com',
          ].includes(url.hostname),
        'Envie um link HTTPS do YouTube, Twitch, Steam Community ou anexo do Discord.',
      );
    }
    const id = String(++s.data.sequencia);
    saveHighlight(
      s,
      {
        id,
        codigo: nextPublicCode(s.data, 'destaque'),
        criador: i.user.id,
        descricao: o.getString('descricao', true),
        url: url?.href ?? null,
        status: 'pendente',
        criado: s.now(),
      },
      media,
    );
    return s.reply(
      `🌟 Envio #${publicCode(s.data.clipes[id])} recebido para revisão da equipe.${media ? ' O anexo foi salvo para análise.' : ''} Ainda não foi publicado.`,
    );
  }
  if (sub === 'ver') {
    const r = Object.values(s.data.registros)
      .filter((r) => r.tipo === 'destaques')
      .at(-1);
    return r ? activityCard(r) : s.reply('A equipe ainda não abriu uma edição de destaques.');
  }
  s.staff(i);
  if (sub === 'pendentes') {
    const codigo = o.getString('codigo');
    if (codigo) {
      const clip = s.data.clipes[codigo];
      ensure(clip?.status === 'pendente', 'Envio pendente não encontrado.');
      return clip.anexo
        ? highlightPreview(s, clip)
        : s.view(`🌟 Envio #${publicCode(clip)}`, `${plain(clip.descricao)}\n${clip.url}`);
    }
    return s.view(
      '🌟 Envios aguardando revisão',
      Object.values(s.data.clipes)
        .filter((c) => c.status === 'pendente')
        .slice(0, 20)
        .map(
          (c) =>
            `**#${publicCode(c)}** • ${mention(c.criador)}\n${plain(c.descricao)}\n${c.anexo ? `📎 Anexo salvo. Ver em /destaque pendentes codigo:${publicCode(c)}` : c.url}`,
        )
        .join('\n\n') || 'Nenhum envio pendente.',
    );
  }
  if (sub === 'abrir')
    return s.reply(
      `🌟 Votação aberta: ${await openHighlights(s, i.user.id, (o.getInteger('horas') ?? 48) * 3600000)}`,
    );
  const clip = s.data.clipes[o.getString('codigo', true)];
  ensure(clip?.status === 'pendente', 'Envio não encontrado ou já revisado.');
  if (sub === 'aprovar') await publishHighlightFile(s, clip);
  clip.status = sub === 'aprovar' ? 'aprovado' : 'recusado';
  clip.revisor = i.user.id;
  clip.revisado = s.now();
  if (clip.status === 'aprovado') {
    const week = weekKey(s.now()),
      opened = Object.values(s.data.registros).some(
        (r) => r.tipo === 'destaques' && r.semana === week,
      );
    clip.semana = opened ? weekKey(s.now() + 7 * 86400000) : week;
  }
  s.save();
  if (sub === 'recusar') discardHighlightFile(s, clip);
  await s.deliver(
    'revisao:' + clip.id,
    clip.criador,
    s.view(
      '🌟 Revisão do seu destaque',
      `**Código do envio:** ${publicCode(clip)}\n**Situação:** ${statusLabel(clip.status)}${sub === 'recusar' ? '\n\n**Motivo da recusa**\n' + plain(o.getString('motivo', true)) : '\n\nSeu envio poderá participar de uma próxima votação de destaques.'}`,
    ),
  );
  return s.reply(
    `🌟 Envio #${publicCode(clip)} atualizado. Situação: ${statusLabel(clip.status)}.`,
  );
}

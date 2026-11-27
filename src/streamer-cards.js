import { decorateEmbed } from './message-templates.js';
/**
 * Aparência do cartão reutilizado por cada streamer.
 * Pode ajustar textos e apresentação; mantenha os links e estados das plataformas.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, escapeMarkdown } from 'discord.js';
import { embed } from './utils.js';
import { STREAM_PLATFORMS } from './streamer-settings.js';
const clean = (value) =>
  escapeMarkdown(
    String(value ?? '')
      .replace(/@/g, '@\u200b')
      .replace(/[\r\n]/g, ' ')
      .slice(0, 180),
  );
function trustedImage(value) {
  try {
    const u = new URL(value);
    return u.protocol === 'https:' &&
      !u.username &&
      !u.password &&
      !u.port &&
      ['static-cdn.jtvnw.net', 'i.ytimg.com', 'images.kick.com', 'files.kick.com'].includes(
        u.hostname,
      )
      ? u.href
      : null;
  } catch {
    return null;
  }
}
export function streamerCard(member, accounts, { paused = false, stale = false } = {}) {
  const live = paused ? [] : accounts.filter((a) => a.estado?.live);
  const title = paused
    ? '⏸️ Divulgação pausada'
    : live.length
      ? '🔴 ' + clean(member.displayName) + ' está ao vivo!'
      : stale
        ? '⚠️ Status temporariamente indisponível'
        : '⚫ Transmissão encerrada';
  const card = embed(
    title,
    paused
      ? 'A divulgação deste criador está pausada pela equipe. Nenhuma transmissão será anunciada enquanto a pausa estiver ativa.'
      : live.length
        ? '**Acompanhe a transmissão**\nEscolha uma plataforma nos botões abaixo. Todos os canais deste cartão pertencem ao mesmo criador da comunidade.'
        : stale
          ? 'Não foi possível confirmar o estado atual das plataformas. O Taverneiro fará uma nova consulta automaticamente.'
          : 'Nenhuma transmissão está confirmada como ao vivo neste momento. Este cartão será atualizado quando uma nova live for identificada.',
    false,
  ).setColor(live.length ? 0xed4245 : 0x586174);
  card.setAuthor({
    name: clean(member.displayName ?? member.user.username),
    url: 'https://discord.com/users/' + member.id,
  });
  const avatar = member.displayAvatarURL?.({ size: 128 });
  if (avatar) card.setThumbnail(avatar);
  for (const a of live)
    card.addFields({
      name: STREAM_PLATFORMS[a.plataforma],
      value: `**${clean(a.estado.titulo || 'Transmissão ao vivo')}**\n**Jogo ou categoria:** ${clean(a.estado.jogo || 'Não informado')}`,
      inline: true,
    });
  if (stale)
    card.addFields({
      name: 'Verificação das plataformas',
      value:
        'Uma das plataformas está temporariamente sem confirmação. O Taverneiro tentará novamente.',
    });
  const image = live.map((a) => trustedImage(a.estado.imagem)).find(Boolean);
  if (image) card.setImage(image);
  card.setFooter({
    text: 'Taverna do Norte • transmissões da comunidade',
  });
  const buttons = live.map((a) =>
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setLabel(
        (a.plataforma === 'youtube' ? 'Assistir no ' : 'Assistir na ') +
          STREAM_PLATFORMS[a.plataforma],
      )
      .setURL(a.estado.url ?? a.url),
  );
  return {
    embeds: [
      decorateEmbed(card, 'streamers', {
        usuario: `<@${member.id}>`,
        username: member.displayName ?? member.user.username,
      }),
    ],
    components: buttons.length ? [new ActionRowBuilder().addComponents(...buttons)] : [],
    allowedMentions: { parse: [] },
  };
}

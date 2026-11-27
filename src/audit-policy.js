/**
 * Seleção de origens da auditoria e exclusão dos eventos de voz.
 * Selecione canais e categorias pelo painel; não retire os filtros de voz e de privacidade.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { AuditLogEvent as A } from 'discord.js';

export const AUDIT_DEFAULTS = Object.freeze({
  ativo: true,
  modo: 'todos',
  canais: [],
  categorias: [],
  eventosServidor: true,
  conteudoMensagens: true,
  preservarAnexos: true,
  solicitarConteudo: false,
  retencaoHoras: 24,
  tipos: {
    exclusoes: true,
    edicoes: true,
    anexos: true,
    cargos: true,
    moderacao: true,
    servidor: true,
    integracoes: true,
  },
});
export const isVoiceChannel = (channel) => [2, 13].includes(channel?.type);
export function migrateAudit(config) {
  config.auditoria = {
    ...structuredClone(AUDIT_DEFAULTS),
    ...config.auditoria,
    tipos: { ...AUDIT_DEFAULTS.tipos, ...config.auditoria?.tipos },
  };
}
const voiceActions = new Set(
  [
    A.MemberMove,
    A.MemberDisconnect,
    A.VoiceChannelStatusCreate,
    A.VoiceChannelStatusDelete,
    A.StageInstanceCreate,
    A.StageInstanceUpdate,
    A.StageInstanceDelete,
    A.SoundboardSoundCreate,
    A.SoundboardSoundUpdate,
    A.SoundboardSoundDelete,
  ].filter(Number.isInteger),
);
const voiceKeys = new Set([
  'mute',
  'deaf',
  'self_mute',
  'self_deaf',
  'self_video',
  'suppress',
  'request_to_speak_timestamp',
]);
const channelActions = new Set([
  A.ChannelCreate,
  A.ChannelUpdate,
  A.ChannelDelete,
  A.ChannelOverwriteCreate,
  A.ChannelOverwriteUpdate,
  A.ChannelOverwriteDelete,
  A.ThreadCreate,
  A.ThreadUpdate,
  A.ThreadDelete,
]);

export function nativeAuditContext(entry) {
  const kind = nativeAuditKind(entry);
  if (
    voiceActions.has(entry.action) ||
    (entry.action === A.MemberUpdate && entry.changes?.some((change) => voiceKeys.has(change.key)))
  )
    return { voice: true };
  if (
    entry.action === A.GuildUpdate &&
    entry.changes?.some((change) =>
      ['afk_channel_id', 'afk_timeout', 'region'].includes(change.key),
    )
  )
    return { voice: true };
  const target = entry.target;
  if (
    String(entry.targetType).includes('ScheduledEvent') &&
    entry.changes?.some(
      (change) =>
        change.key === 'entity_type' &&
        [change.old, change.new].some((type) => [1, 2].includes(type)),
    )
  )
    return { voice: true };
  if (
    String(entry.targetType).includes('ScheduledEvent') &&
    ![1, 2, 3].includes(target?.entityType ?? target?.entity_type)
  )
    return { unknownChannel: true };
  if (
    [1, 2].includes(target?.entityType ?? target?.entity_type) &&
    String(entry.targetType).includes('ScheduledEvent')
  )
    return { voice: true };
  const direct = entry.extra?.channel ?? target?.channel;
  const channelEvent =
    channelActions.has(entry.action) || ['Channel', 'Thread'].includes(entry.targetType);
  const channel = channelEvent ? target : direct;
  if (
    isVoiceChannel(channel) ||
    isVoiceChannel(direct) ||
    (channelEvent &&
      entry.changes?.some(
        (change) =>
          change.key === 'type' && [change.old, change.new].some((type) => [2, 13].includes(type)),
      ))
  )
    return { voice: true };
  const id =
    direct?.id ??
    entry.extra?.channelId ??
    entry.extra?.channel_id ??
    target?.channelId ??
    target?.channel_id ??
    (channelEvent || entry.action === A.MessageBulkDelete ? entry.targetId : null);
  if (id)
    return {
      kind,
      channelId: id,
      channel: channel?.id === id ? channel : null,
      channelEvent: true,
    };
  // Um evento de canal/convite sem origem conhecida não pode ser classificado como evento global.
  if (channelEvent || ['Invite', 'Webhook'].includes(entry.targetType))
    return { unknownChannel: true };
  return { kind };
}

export async function auditAllowed(config, context = {}, resolveChannel = async () => null) {
  const settings = { ...AUDIT_DEFAULTS, ...config.auditoria };
  if (
    !settings.ativo ||
    (context.kind && settings.tipos?.[context.kind] === false) ||
    context.voice ||
    context.unknownChannel ||
    !['todos', 'selecionados'].includes(settings.modo)
  )
    return false;
  let channel = context.channel,
    id = context.channelId ?? channel?.id;
  if (!id) return settings.eventosServidor === true;
  if (id === config.canais?.auditoria) return false;
  if (isVoiceChannel(channel)) return false;
  const resolved = await resolveChannel(id);
  channel = resolved?.type != null ? resolved : channel;
  if (channel?.parent_id && !channel.parentId)
    channel = { ...channel, parentId: channel.parent_id };
  if (
    !channel ||
    (channel.guildId && channel.guildId !== config.guildId) ||
    (channel.guild?.id && channel.guild.id !== config.guildId) ||
    channel.type == null ||
    isVoiceChannel(channel)
  )
    return false;
  const chain = [channel];
  for (let depth = 0; depth < 3 && chain.at(-1)?.parentId; depth++) {
    const parent = await resolveChannel(chain.at(-1).parentId);
    if (!parent || chain.some((item) => item.id === parent.id)) break;
    if (isVoiceChannel(parent)) return false;
    chain.push(parent);
  }
  if (settings.modo === 'todos') return true;
  if (!Array.isArray(settings.canais) || !Array.isArray(settings.categorias)) return false;
  return chain.some((item) =>
    item.type === 4 ? settings.categorias.includes(item.id) : settings.canais.includes(item.id),
  );
}

export function nativeAuditKind(entry) {
  const name = A[entry.action] ?? '';
  if (/Message.*Delete/.test(name)) return 'exclusoes';
  if (/Role/.test(name)) return 'cargos';
  if (
    /Ban|Kick|Prune|AutoModeration/.test(name) ||
    (name === 'MemberUpdate' &&
      entry.changes?.some((c) => c.key === 'communication_disabled_until'))
  )
    return 'moderacao';
  if (/Integration|Webhook|BotAdd/.test(name)) return 'integracoes';
  return 'servidor';
}
export function auditTextKind(title) {
  if (typeof title !== 'string') return null;
  if (/mensage.*exclu|exclusão.*mensage/i.test(title)) return 'exclusoes';
  if (/mensage.*edit/i.test(title)) return 'edicoes';
  if (/cargo|conquista/i.test(title)) return 'cargos';
  if (/ban|expuls|puni|modera|timeout|proteção/i.test(title)) return 'moderacao';
  if (/integra|webhook|bot adicionado/i.test(title)) return 'integracoes';
  return 'servidor';
}

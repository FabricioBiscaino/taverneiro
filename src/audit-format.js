import { decorateEmbed } from './message-templates.js';
/**
 * Textos legíveis dos registros de auditoria.
 * Metadados administrativos ficam aqui; conteúdo de mensagens autorizado fica em audit-message-cards.js.
 * Não acrescente credenciais nem cópias de atendimentos privados aos registros.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { AuditLogEvent as A, PermissionsBitField, escapeMarkdown } from 'discord.js';
import { embed, cut } from './utils.js';

// Lista permitida de metadados: nunca despeja o objeto bruto recebido do Discord.
export const auditText = (value) =>
  escapeMarkdown(
    cut(value, 800)
      .replace(
        /https?:\/\/\S+|(?:discord\.gg|discord(?:app)?\.com\/invite)\/\S+/gi,
        '[link omitido]',
      )
      .replace(/@/g, '@\u200b'),
  );
export const when = (value) => {
  const ms =
    value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(ms) && ms > 0
    ? `<t:${Math.floor(ms / 1000)}:f> (<t:${Math.floor(ms / 1000)}:R>)`
    : 'Não informado pelo Discord';
};
export function userInfo(value, fallbackId) {
  const user = value?.user ?? value;
  const id = user?.id ?? fallbackId;
  return [
    id ? `<@${id}>` : 'Usuário não informado',
    user?.username ? `**Usuário:** @${auditText(user.username)}` : null,
    user?.globalName ? `**Nome:** ${auditText(user.globalName)}` : null,
    id ? `**ID:** \`${id}\`` : null,
  ]
    .filter(Boolean)
    .join('\n');
}
export function auditCard(title, description, fields = [], date = Date.now()) {
  const card = embed(`🧾 ${title}`, description, false)
    .setTimestamp(date)
    .setFooter({ text: '🐉 Taverna do Norte • auditoria da equipe' });
  if (fields.length)
    card.addFields(
      fields.slice(0, 20).map((f) => ({
        name: cut(f.name, 256),
        value: cut(f.value || 'Não informado', 1024),
        inline: f.inline ?? false,
      })),
    );
  return decorateEmbed(card,'auditoria');
}

const actionNames = {
  GuildUpdate: 'Configurações do servidor alteradas',
  ChannelCreate: 'Canal criado',
  ChannelUpdate: 'Canal alterado',
  ChannelDelete: 'Canal excluído',
  ChannelOverwriteCreate: 'Permissões de canal adicionadas',
  ChannelOverwriteUpdate: 'Permissões de canal alteradas',
  ChannelOverwriteDelete: 'Permissões de canal removidas',
  MemberKick: 'Membro expulso',
  MemberPrune: 'Limpeza de membros inativos',
  MemberBanAdd: 'Membro banido',
  MemberBanRemove: 'Banimento removido',
  MemberUpdate: 'Dados de membro alterados',
  MemberRoleUpdate: 'Cargos de membro alterados',
  MemberMove: 'Membros movidos na voz',
  MemberDisconnect: 'Membros desconectados da voz',
  BotAdd: 'Bot adicionado',
  RoleCreate: 'Cargo criado',
  RoleUpdate: 'Cargo alterado',
  RoleDelete: 'Cargo excluído',
  InviteCreate: 'Convite criado',
  InviteUpdate: 'Convite alterado',
  InviteDelete: 'Convite removido',
  WebhookCreate: 'Integração de mensagens criada',
  WebhookUpdate: 'Integração de mensagens alterada',
  WebhookDelete: 'Integração de mensagens removida',
  MessageDelete: 'Mensagem excluída pela moderação',
  MessageBulkDelete: 'Mensagens excluídas em lote',
  MessagePin: 'Mensagem fixada',
  MessageUnpin: 'Mensagem desafixada',
  IntegrationCreate: 'Aplicativo integrado',
  IntegrationUpdate: 'Integração de aplicativo alterada',
  IntegrationDelete: 'Integração de aplicativo removida',
  ApplicationCommandPermissionUpdate: 'Permissões de comandos alteradas',
  StageInstanceCreate: 'Sessão de palco iniciada',
  StageInstanceUpdate: 'Sessão de palco alterada',
  StageInstanceDelete: 'Sessão de palco encerrada',
  GuildScheduledEventCreate: 'Evento agendado criado',
  GuildScheduledEventUpdate: 'Evento agendado alterado',
  GuildScheduledEventDelete: 'Evento agendado excluído',
  ThreadCreate: 'Tópico criado',
  ThreadUpdate: 'Tópico alterado',
  ThreadDelete: 'Tópico excluído',
  AutoModerationRuleCreate: 'Regra do AutoMod criada',
  AutoModerationRuleUpdate: 'Regra do AutoMod alterada',
  AutoModerationRuleDelete: 'Regra do AutoMod removida',
  AutoModerationBlockMessage: 'Mensagem bloqueada pelo AutoMod',
  AutoModerationFlagToChannel: 'Alerta do AutoMod',
  AutoModerationUserCommunicationDisabled: 'Tempo de espera aplicado pelo AutoMod',
  EmojiCreate: 'Emoji criado',
  EmojiUpdate: 'Emoji alterado',
  EmojiDelete: 'Emoji removido',
  StickerCreate: 'Figurinha criada',
  StickerUpdate: 'Figurinha alterada',
  StickerDelete: 'Figurinha removida',
  OnboardingCreate: 'Recepção da comunidade criada',
  OnboardingUpdate: 'Recepção da comunidade alterada',
  OnboardingPromptCreate: 'Pergunta de recepção criada',
  OnboardingPromptUpdate: 'Pergunta de recepção alterada',
  OnboardingPromptDelete: 'Pergunta de recepção excluída',
};
const names = Object.fromEntries(
  Object.entries(actionNames)
    .filter(([key]) => A[key] !== undefined)
    .map(([key, value]) => [A[key], value]),
);
const permissionLabels = {
  Administrator: 'Administrador',
  ViewChannel: 'Ver canal',
  SendMessages: 'Enviar mensagens',
  ReadMessageHistory: 'Ver histórico',
  EmbedLinks: 'Inserir links',
  AttachFiles: 'Anexar arquivos',
  AddReactions: 'Adicionar reações',
  UseApplicationCommands: 'Usar comandos de aplicativos',
  ManageGuild: 'Gerenciar servidor',
  ManageChannels: 'Gerenciar canais',
  ManageRoles: 'Gerenciar cargos e permissões',
  ManageMessages: 'Gerenciar mensagens',
  ViewAuditLog: 'Ver registro de auditoria',
  ManageWebhooks: 'Gerenciar integrações',
  KickMembers: 'Expulsar membros',
  BanMembers: 'Banir membros',
  ModerateMembers: 'Aplicar tempo de espera',
  ManageNicknames: 'Gerenciar apelidos',
  ChangeNickname: 'Alterar apelido',
  Connect: 'Conectar na voz',
  Speak: 'Falar',
  MuteMembers: 'Silenciar membros',
  DeafenMembers: 'Desativar áudio de membros',
  MoveMembers: 'Mover membros',
  Stream: 'Transmitir vídeo',
  UseVAD: 'Usar detecção de voz',
  PrioritySpeaker: 'Voz prioritária',
  RequestToSpeak: 'Pedir para falar no palco',
  MentionEveryone: 'Mencionar todos',
  ManageThreads: 'Gerenciar tópicos',
  CreatePublicThreads: 'Criar tópicos públicos',
  CreatePrivateThreads: 'Criar tópicos privados',
  SendMessagesInThreads: 'Enviar mensagens em tópicos',
  ManageEvents: 'Gerenciar eventos',
  CreateEvents: 'Criar eventos',
  ManageGuildExpressions: 'Gerenciar emojis e figurinhas',
  UseExternalEmojis: 'Usar emojis externos',
  UseExternalStickers: 'Usar figurinhas externas',
  UseSoundboard: 'Usar efeitos sonoros',
  UseExternalSounds: 'Usar sons externos',
  UseEmbeddedActivities: 'Usar atividades',
  SendVoiceMessages: 'Enviar mensagens de voz',
  SendPolls: 'Enviar enquetes',
  BypassSlowmode: 'Ignorar modo lento',
};
function permissionNames(value) {
  try {
    return [...new Set(new PermissionsBitField(BigInt(value ?? 0)).toArray())].map(
      (name) => permissionLabels[name] ?? 'Outra permissão do Discord',
    );
  } catch {
    return [];
  }
}
function permissionDiff(change) {
  const before = new Set(permissionNames(change.old)),
    after = new Set(permissionNames(change.new));
  const added = [...after].filter((p) => !before.has(p)),
    removed = [...before].filter((p) => !after.has(p));
  const positive =
    change.key === 'deny'
      ? 'Passou a negar'
      : change.key === 'allow'
        ? 'Passou a permitir'
        : 'Permissões concedidas';
  const negative =
    change.key === 'deny'
      ? 'Deixou de negar'
      : change.key === 'allow'
        ? 'Deixou de permitir'
        : 'Permissões retiradas';
  return [
    added.length ? `**${positive}:** ${added.join(', ')}` : '',
    removed.length ? `**${negative}:** ${removed.join(', ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
const labels = {
  name: 'Nome',
  nick: 'Apelido no servidor',
  hoist: 'Exibir membros separados por cargo',
  mentionable: 'Cargo pode ser mencionado',
  nsfw: 'Restrição de idade',
  mute: 'Silenciado pela equipe',
  deaf: 'Áudio desativado pela equipe',
  rate_limit_per_user: 'Modo lento',
  user_limit: 'Limite de pessoas na voz',
  bitrate: 'Qualidade de áudio',
  communication_disabled_until: 'Fim do tempo de espera',
  archived: 'Tópico arquivado',
  locked: 'Tópico bloqueado',
  verification_level: 'Verificação para participar',
  explicit_content_filter: 'Filtro de imagens explícitas',
  default_message_notifications: 'Notificações padrão',
  afk_timeout: 'Tempo para ficar ausente',
  color: 'Cor do cargo',
  parent_id: 'Categoria do canal',
  channel_id: 'Canal',
  system_channel_id: 'Canal de mensagens do servidor',
  rules_channel_id: 'Canal de regras',
};
function valueText(key, value, guild) {
  if (value === undefined || value === null || value === '') return 'Não definido';
  if (typeof value === 'boolean') return value ? 'Sim' : 'Não';
  if (key === 'communication_disabled_until') return when(value);
  if (['parent_id', 'channel_id', 'system_channel_id', 'rules_channel_id'].includes(key))
    return `<#${value}>${guild.channels?.cache.get(value)?.name ? ` (${auditText(guild.channels.cache.get(value).name)})` : ''}`;
  if (key === 'verification_level')
    return (
      [
        'Nenhuma',
        'Baixa: e-mail verificado',
        'Média: conta com mais de 5 minutos',
        'Alta: 10 minutos no servidor',
        'Máxima: telefone verificado',
      ][Number(value)] ?? 'Nível atualizado'
    );
  if (key === 'explicit_content_filter')
    return (
      ['Desativado', 'Filtrar membros sem cargo', 'Filtrar todos os membros'][Number(value)] ??
      'Filtro atualizado'
    );
  if (key === 'default_message_notifications')
    return Number(value) === 1 ? 'Somente menções' : 'Todas as mensagens';
  if (key === 'rate_limit_per_user')
    return Number(value) ? `${value} segundos entre mensagens` : 'Desligado';
  if (key === 'afk_timeout') return `${Number(value) / 60} minutos`;
  if (key === 'user_limit') return Number(value) ? `${value} pessoas` : 'Sem limite';
  if (key === 'bitrate') return `${Number(value) / 1000} kbps`;
  if (key === 'color') return `#${Number(value).toString(16).padStart(6, '0')}`;
  return auditText(value);
}
export function describeChanges(changes = [], guild) {
  const lines = [];
  let omitted = 0;
  for (const change of changes) {
    if (['permissions', 'allow', 'deny'].includes(change.key)) {
      const result = permissionDiff(change);
      if (result) lines.push(result);
    } else if (['$add', '$remove'].includes(change.key)) {
      const roles = change.new ?? change.old;
      if (Array.isArray(roles))
        lines.push(
          `**Cargos ${change.key === '$add' ? 'adicionados' : 'removidos'}:** ${roles
            .slice(0, 12)
            .map(
              (r) =>
                `${auditText(r.name ?? guild.roles?.cache.get(r.id)?.name ?? 'Cargo')} (ID ${r.id})`,
            )
            .join(', ')}`,
        );
    } else if (labels[change.key])
      lines.push(
        `**${labels[change.key]}**\nAntes: ${valueText(change.key, change.old, guild)}\nDepois: ${valueText(change.key, change.new, guild)}`,
      );
    else if (['icon_hash', 'avatar_hash', 'banner_hash', 'splash_hash'].includes(change.key))
      lines.push('**Imagem do perfil/servidor:** atualizada.');
    else if (!['id', 'type', 'code', 'token', 'url', 'permission_overwrites'].includes(change.key))
      omitted++;
    else if (change.key === 'permission_overwrites')
      lines.push(
        '**Permissões do canal:** atualizadas. Confira os registros de permissão para os detalhes.',
      );
  }
  if (omitted)
    lines.push(
      'Outras propriedades foram alteradas; consulte o registro nativo do Discord para os detalhes.',
    );
  return (
    cut(lines.join('\n\n'), 1000) ||
    'O Discord não forneceu alterações detalhadas para este evento.'
  );
}

function targetInfo(entry, guild) {
  const id = entry.targetId,
    target = entry.target;
  if (entry.targetType === 'Invite') return 'Convite do servidor (código e link omitidos)';
  if (entry.action === A.MessageBulkDelete)
    return id ? `<#${id}>\n**ID do canal:** \`${id}\`` : 'Canal não informado';
  if (entry.targetType === 'User' || entry.targetType === 'Message') return userInfo(target, id);
  const previousName = entry.changes?.find((c) => c.key === 'name');
  const name = target?.name ?? previousName?.new ?? previousName?.old;
  if (['Channel', 'Thread'].includes(entry.targetType))
    return (
      [
        id ? `<#${id}>` : '',
        name ? `**Nome:** ${auditText(name)}` : '',
        id ? `**ID:** \`${id}\`` : '',
      ]
        .filter(Boolean)
        .join('\n') || 'Canal não informado'
    );
  if (entry.targetType === 'Guild') return `${auditText(guild.name)}\n**ID:** \`${guild.id}\``;
  return [
    name ? `**Nome:** ${auditText(name)}` : 'Objeto não informado pelo Discord',
    id && /^\d{17,20}$/.test(id) ? `**ID:** \`${id}\`` : '',
  ]
    .filter(Boolean)
    .join('\n');
}
export function nativeAuditEmbed(entry, guild) {
  const title = names[entry.action] ?? 'Ação administrativa registrada';
  const fields = [
    { name: '👤 Quem realizou', value: userInfo(entry.executor, entry.executorId), inline: true },
    { name: '🎯 Quem ou o que foi afetado', value: targetInfo(entry, guild), inline: true },
  ];
  const extra = entry.extra;
  const details = [];
  if (extra?.channel?.id) details.push(`**Canal:** <#${extra.channel.id}>`);
  if (Number.isFinite(extra?.count)) details.push(`**Quantidade afetada:** ${extra.count}`);
  if (Number.isFinite(extra?.removed))
    details.push(
      `**Membros removidos:** ${extra.removed}\n**Tempo de inatividade:** ${extra.days} dias`,
    );
  if (extra?.autoModerationRuleName)
    details.push(`**Regra:** ${auditText(extra.autoModerationRuleName)}`);
  if (
    [A.ChannelOverwriteCreate, A.ChannelOverwriteUpdate, A.ChannelOverwriteDelete].includes(
      entry.action,
    ) &&
    extra?.id
  ) {
    const role = guild.roles?.cache.get(extra.id);
    details.push(
      role || extra.type === '0'
        ? `**Permissões do cargo:** ${auditText(role?.name ?? extra.name ?? 'Cargo')} (ID ${extra.id})`
        : `**Permissões do membro:** ${userInfo(extra.user, extra.id)}`,
    );
  }
  if (extra?.messageId && extra?.channel?.id)
    details.push(
      `[Abrir mensagem](https://discord.com/channels/${guild.id}/${extra.channel.id}/${extra.messageId})`,
    );
  if (details.length) fields.push({ name: '📍 Detalhes da ação', value: details.join('\n') });
  if (entry.changes?.length)
    fields.push({ name: '🔎 O que mudou', value: describeChanges(entry.changes, guild) });
  fields.push({
    name: '📝 Motivo',
    value: entry.reason ? auditText(entry.reason) : 'Nenhum motivo informado pelo responsável.',
  });
  fields.push({ name: '🕒 Quando aconteceu', value: when(entry.createdTimestamp), inline: true });
  fields.push({ name: 'Referência no Discord', value: `Registro: \`${entry.id}\``, inline: true });
  return auditCard(
    title,
    [A.MessageDelete, A.MessageBulkDelete].includes(entry.action)
      ? 'Registro administrativo do Discord: informa o responsável e a quantidade disponível, mas não inclui o texto ou os arquivos excluídos. Consulte os cards de conteúdo das mensagens; não há associação automática entre este registro e uma mensagem específica.'
      : 'Ação registrada pelo Discord. Veja abaixo o responsável, o destino e os detalhes disponíveis.',
    fields,
    entry.createdTimestamp ?? Date.now(),
  );
}

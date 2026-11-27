import { decorateEmbed } from './message-templates.js';
/**
 * Utilitários comuns e validações de cargos e alvos da moderação.
 * Textos e cores podem mudar; hierarquia e rejeição de cargos privilegiados são proteções.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { EmbedBuilder, PermissionFlagsBits as P } from 'discord.js';

export class UserError extends Error {}
export const cut = (value, limit = 1000) => String(value ?? '').slice(0, limit);
export const text = (value) => cut(value).replace(/@/g, '@\u200b');
export const embed = (title, description, template = 'outros', variables = {}) =>
  decorateEmbed(
    new EmbedBuilder()
      .setColor(0xc99a36)
      .setTitle(cut(title, 256))
      .setDescription(cut(description, 4000))
      .setFooter({ text: '🐉 Taverna do Norte' })
      .setTimestamp(),
    template,
    variables,
  );
export const money = (cents, currency = 'BRL') =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency }).format(cents / 100);
export const duration = (seconds) =>
  !Number.isFinite(seconds) || seconds <= 0
    ? 'duração indisponível'
    : `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
export const permissionName = (permission) =>
  ({
    [P.Administrator]: 'Administrador',
    [P.ManageGuild]: 'Gerenciar servidor',
    [P.ManageRoles]: 'Gerenciar cargos',
    [P.ManageChannels]: 'Gerenciar canais',
    [P.ManageMessages]: 'Gerenciar mensagens',
    [P.ModerateMembers]: 'Moderar membros',
    [P.KickMembers]: 'Expulsar membros',
    [P.BanMembers]: 'Banir membros',
    [P.ViewAuditLog]: 'Ver registro de auditoria',
    [P.MoveMembers]: 'Mover membros',
    [P.CreateEvents]: 'Criar eventos',
  })[String(permission)] ?? 'a permissão exigida por esta função';
export function requirePermission(i, permission) {
  if (!i.memberPermissions?.has(permission))
    throw new UserError(
      `Seu cargo não tem permissão para usar esta função. É necessário ${permissionName(permission)}; peça à equipe para conferir seus cargos e as regras do canal.`,
    );
}
export function assertRoleSafe(role, guild, botMember) {
  const dangerous = [
    P.Administrator,
    P.ManageGuild,
    P.ManageRoles,
    P.ManageChannels,
    P.ManageWebhooks,
    P.ViewAuditLog,
    P.BanMembers,
    P.KickMembers,
    P.ModerateMembers,
    P.ManageMessages,
    P.PinMessages,
    P.ManageThreads,
    P.MentionEveryone,
    P.ManageNicknames,
    P.ManageEvents,
    P.ManageGuildExpressions,
    P.MuteMembers,
    P.DeafenMembers,
    P.MoveMembers,
  ];
  const hasProtectedOverride =
    role &&
    guild.channels?.cache.some((ch) =>
      ch.permissionOverwrites?.cache
        .get(role.id)
        ?.allow.any([
          P.ViewChannel,
          P.ManageChannels,
          P.ManageMessages,
          P.ManageRoles,
          P.MuteMembers,
          P.MoveMembers,
        ]),
    );
  if (
    !role ||
    role.id === guild.id ||
    role.managed ||
    hasProtectedOverride ||
    dangerous.some((p) => role.permissions.has(p)) ||
    role.position >= botMember.roles.highest.position
  ) {
    const target = role?.id && /^\d{17,20}$/.test(role.id) ? ` Cargo: <@&${role.id}>.` : '';
    const reason = !role
      ? 'O cargo não foi encontrado.'
      : role.id === guild.id
        ? 'O cargo @everyone não pode ser usado.'
        : role.managed
          ? 'Esse cargo é gerenciado por uma integração e não pode ser atribuído por esta função.'
          : hasProtectedOverride
            ? 'Esse cargo libera acesso ou gerenciamento protegido em algum canal; selecione outro cargo.'
            : dangerous.some((p) => role.permissions.has(p))
              ? 'Esse cargo possui poderes de equipe; use um cargo sem esses privilégios.'
              : 'Mova o cargo do Taverneiro para uma posição acima desse cargo na lista de cargos do servidor.';
    throw new UserError(
      `Escolha um cargo comum de membro, sem poderes de equipe e abaixo do cargo do bot.${target} ${reason}`,
    );
  }
}
export function assertTarget(i, member, botMember) {
  if (!member)
    throw new UserError(
      'O membro não foi encontrado no servidor. Confira se ele ainda participa e selecione-o novamente.',
    );
  if (member.id === i.user.id)
    throw new UserError(
      'Escolha outro membro humano: você não pode aplicar esta ação em si mesmo.',
    );
  if (member.id === botMember.id)
    throw new UserError(
      'Esta ação não pode ser aplicada ao próprio Taverneiro. Escolha outro membro humano.',
    );
  if (member.id === i.guild.ownerId)
    throw new UserError(
      'O dono do servidor não pode ser moderado pelo bot. Escolha outro membro humano.',
    );
  if (member.user.bot)
    throw new UserError(
      'Este comando foi limitado a pessoas. Escolha outro membro humano para esta ação.',
    );
  if (
    i.user.id !== i.guild.ownerId &&
    member.roles.highest.comparePositionTo(i.member.roles.highest) >= 0
  )
    throw new UserError(
      `Você só pode moderar membros com cargo abaixo do seu. O membro <@${member.id}> tem cargo igual ou superior; peça a um responsável autorizado da equipe.`,
    );
  if (member.roles.highest.comparePositionTo(botMember.roles.highest) >= 0)
    throw new UserError(
      `O membro <@${member.id}> tem cargo igual ou acima do cargo do bot. Coloque o Taverneiro acima desse cargo para aplicar a ação.`,
    );
}
export function publicHttps(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    throw new UserError('Use um link HTTPS válido ou o nome de uma música.');
  }
  const host = url.hostname.toLowerCase();
  // Rejeita IPs literais, rede local e credenciais. O resolvedor de mídia aceita apenas YouTube.
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    host === 'localhost' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    /^\d+(\.\d+){3}$/.test(host) ||
    host.includes(':') ||
    host.startsWith('[')
  )
    throw new UserError('Use um link HTTPS público, sem senha ou endereço de rede local.');
  return url;
}

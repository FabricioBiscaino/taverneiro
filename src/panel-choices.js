/**
 * Opções de canais e cargos acessíveis ao administrador e ao bot.
 * Preserve as verificações de servidor, visibilidade e capacidade de publicação.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';

const has = (bits, values) => values.every((value) => (bits & value) === value);
export function channelPermissions(guild, channel, userId, roleIds) {
  let bits = BigInt(guild.roles.find((r) => r.id === guild.id)?.permissions ?? '0');
  for (const role of guild.roles) if (roleIds.includes(role.id)) bits |= BigInt(role.permissions);
  if ((bits & P.Administrator) !== 0n) return Object.values(P).reduce((all, bit) => all | bit, 0n);
  const overwrites = channel.permission_overwrites ?? [],
    everyone = overwrites.find((o) => o.id === guild.id);
  if (everyone) bits = (bits & ~BigInt(everyone.deny)) | BigInt(everyone.allow);
  let deny = 0n,
    allow = 0n;
  for (const row of overwrites)
    if (roleIds.includes(row.id)) {
      deny |= BigInt(row.deny);
      allow |= BigInt(row.allow);
    }
  bits = (bits & ~deny) | allow;
  const personal = overwrites.find((o) => o.id === userId);
  if (personal) bits = (bits & ~BigInt(personal.deny)) | BigInt(personal.allow);
  return bits;
}
export function panelChoices(guild, channels, bot) {
  return {
    channels: channels.map((channel) => {
      const permissions = channelPermissions(guild, channel, bot.user.id, bot.roles),
        publicPermissions = channelPermissions(guild, channel, '', []);
      return {
        id: channel.id,
        guildId: guild.id,
        name: channel.name,
        type: channel.type,
        public: has(publicPermissions, [P.ViewChannel]),
        adminCanView: true,
        botCanView: has(permissions, [P.ViewChannel]),
        botCanAttach: has(permissions, [P.ViewChannel, P.AttachFiles]),
        missingPublish: [
          [P.ViewChannel, 'Ver canal'],
          [P.SendMessages, 'Enviar mensagens'],
          [P.EmbedLinks, 'Inserir links'],
          [P.ReadMessageHistory, 'Ler histórico'],
        ]
          .filter(([bit]) => !has(permissions, [bit]))
          .map(([, name]) => name),
        botCanPublish: has(permissions, [
          P.ViewChannel,
          P.SendMessages,
          P.EmbedLinks,
          P.ReadMessageHistory,
        ]),
        botCanUseVoice: has(permissions, [P.ViewChannel, P.Connect, P.Speak]),
        publicVoice: has(publicPermissions, [P.ViewChannel, P.Connect, P.Speak]),
        botCanManageApprovals: has(permissions, [
          P.ViewChannel,
          P.ManageChannels,
          P.ManageRoles,
          P.SendMessages,
          P.EmbedLinks,
          P.ReadMessageHistory,
        ]),
        botCanManageVoice: has(permissions, [
          P.ViewChannel,
          P.Connect,
          P.ManageChannels,
          P.ManageRoles,
          P.MoveMembers,
        ]),
        botCanMoveVoice: has(permissions, [P.ViewChannel, P.Connect, P.MoveMembers]),
      };
    }),
    roles: guild.roles.map((role) => ({
      ...role,
      guildId: guild.id,
      managed: role.managed ?? false,
      botCanManage:
        bot.roles
          .map((id) => guild.roles.find((r) => r.id === id)?.position ?? 0)
          .reduce((a, b) => Math.max(a, b), 0) > (role.position ?? 0) &&
        (channelPermissions(guild, { permission_overwrites: [] }, bot.user.id, bot.roles) &
          P.ManageRoles) !==
          0n &&
        !channels.some((ch) =>
          ch.permission_overwrites?.some(
            (o) =>
              o.id === role.id &&
              (BigInt(o.allow) &
                (P.ViewChannel |
                  P.ManageChannels |
                  P.ManageMessages |
                  P.ManageRoles |
                  P.MuteMembers |
                  P.MoveMembers)) !==
                0n,
          ),
        ),
    })),
  };
}

/** Seleção de voz/palco e permissões de eventos nativos da agenda. Não abre uma transmissão. */
import {
  ChannelType,
  GuildScheduledEventEntityType as E,
  PermissionFlagsBits as P,
} from 'discord.js';
import { ensure } from './activities-core.js';

export function agendaEntityType(channel) {
  return !channel
    ? E.External
    : channel.type === ChannelType.GuildStageVoice
      ? E.StageInstance
      : E.Voice;
}

export function validateAgendaChannel(channel, guild, member = null) {
  ensure(
    channel?.guildId === guild.id &&
      [ChannelType.GuildVoice, ChannelType.GuildStageVoice].includes(channel.type) &&
      (!member || channel.permissionsFor(member)?.has(P.ViewChannel)) &&
      channel.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel),
    'Escolha um canal público de voz ou palco deste servidor que você possa visualizar.',
  );
}

export function validateAgendaNativePermissions(channel, bot) {
  if (!channel) {
    ensure(
      bot.permissions?.has(P.CreateEvents),
      'Permita Criar eventos ao Taverneiro para usar a integração nativa.',
    );
    return;
  }
  const stage = channel.type === ChannelType.GuildStageVoice;
  const needed = stage
    ? [P.ViewChannel, P.CreateEvents, P.ManageChannels, P.MuteMembers, P.MoveMembers]
    : [P.ViewChannel, P.Connect, P.CreateEvents];
  ensure(
    channel.permissionsFor(bot)?.has(needed),
    stage
      ? `No palco <#${channel.id}>, permita ao Taverneiro Ver canal, Criar eventos, Gerenciar canais, Silenciar membros e Mover membros para criar o evento nativo.`
      : `Na sala <#${channel.id}>, permita ao Taverneiro Ver canal, Conectar e Criar eventos para criar o evento nativo.`,
  );
}

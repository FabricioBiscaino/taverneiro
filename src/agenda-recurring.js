/** Edições recorrentes têm inscrição própria. A integração nativa é retomável e nunca confirma presença. */
import { ChannelType, GuildScheduledEventPrivacyLevel as V } from 'discord.js';
import {
  agendaEntityType,
  validateAgendaChannel,
  validateAgendaNativePermissions,
} from './agenda-channels.js';
export async function prepareRecurringNative(s, r) {
  if (!r.nativoPendente || r.eventoDiscord || r.status !== 'aberto' || r.inicio <= s.now()) return;
  const guild = s.client.guilds.cache.get(s.config.guildId),
    me = guild.members.me ?? (await guild.members.fetchMe());
  let voice = null;
  if (r.voz) {
    voice = await s.client.channels.fetch(r.voz);
    validateAgendaChannel(voice, guild);
  }
  validateAgendaNativePermissions(voice, me);
  const entityType = agendaEntityType(voice);
  const all = await guild.scheduledEvents.fetch();
  const old = all.find(
    (e) =>
      e.creatorId === s.client.user.id &&
      e.name === r.titulo &&
      e.scheduledStartTimestamp === r.inicio &&
      e.description === r.descricao &&
      e.entityType === entityType &&
      (e.channelId ?? null) === (voice?.id ?? null),
  );
  if (!s.upgrades.enabled('agenda') || r.status !== 'aberto') return;
  const event =
    old ??
    (await guild.scheduledEvents.create({
      name: r.titulo,
      description: r.descricao,
      scheduledStartTime: r.inicio,
      scheduledEndTime: r.fim,
      privacyLevel: V.GuildOnly,
      entityType,
      ...(voice
        ? { channel: voice.id }
        : { entityMetadata: { location: 'Taverna do Norte • consulte o canal da agenda' } }),
      reason: 'Edição recorrente da Agenda da Taverna',
    }));
  r.palco = voice?.type === ChannelType.GuildStageVoice;
  r.eventoDiscord = event.id;
  r.nativoPendente = false;
  s.save();
}

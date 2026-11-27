/** Uma pessoa por voto, apenas ouvintes humanos presentes na sala da faixa atual. */
export function musicListeners(channel) {
  return [...(channel?.members?.values() ?? [])].filter(
    (m) =>
      !m.user.bot &&
      !m.pending &&
      !m.voice?.selfDeaf &&
      !m.voice?.serverDeaf &&
      !m.isCommunicationDisabled?.(),
  );
}
export function skipVoteStatus(session, channel, settings = {}, now = Date.now()) {
  const listeners = musicListeners(channel),
    ids = new Set(listeners.map((m) => m.id));
  if (
    !session.skipVotes ||
    session.skipVotes.track !== session.current ||
    session.skipVotes.expires <= now
  )
    session.skipVotes = {
      track: session.current,
      users: new Set(),
      expires: now + (settings.expiraSegundos ?? 60) * 1000,
    };
  for (const id of session.skipVotes.users) if (!ids.has(id)) session.skipVotes.users.delete(id);
  const needed = Math.max(
    1,
    Math.min(
      listeners.length,
      Math.max(
        settings.minimo ?? 2,
        Math.ceil((listeners.length * (settings.percentual ?? 50)) / 100),
      ),
    ),
  );
  return {
    listeners: ids,
    needed,
    votes: session.skipVotes.users.size,
    expires: session.skipVotes.expires,
  };
}

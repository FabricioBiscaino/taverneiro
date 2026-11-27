/** Vínculo interno de playlists: nunca depende de um código de suporte visível no card novo. */
import { ensure } from './activities-core.js';

function registry(s) {
  const db = s.store.database?.db;
  if (db)
    db.exec(`CREATE TABLE IF NOT EXISTS activity_publications (
    guild TEXT NOT NULL,board TEXT NOT NULL,playlist TEXT NOT NULL,owner TEXT NOT NULL,
    channel TEXT NOT NULL,message TEXT NOT NULL,bot TEXT NOT NULL,
    PRIMARY KEY(guild,board),UNIQUE(guild,channel,message))`);
  else s.publicationBindings ??= new Map();
  return db;
}
function expected(s, board, channel, message) {
  return {
    guild: s.config.guildId,
    board: board.id,
    playlist: board.playlistId,
    owner: board.criador,
    channel: channel.id,
    message: message.id,
    bot: s.client.user.id,
  };
}
export function bindPublication(s, board, channel, message) {
  ensure(
    board.tipo === 'playlist' &&
      board.guildId === s.config.guildId &&
      board.playlistId &&
      board.criador &&
      channel.guildId === s.config.guildId &&
      message.author?.id === s.client.user.id &&
      (!message.channelId || message.channelId === channel.id) &&
      (!message.guildId || message.guildId === s.config.guildId),
    'A publicação não corresponde à playlist deste servidor.',
  );
  const db = registry(s),
    row = expected(s, board, channel, message);
  if (db)
    db.prepare(
      `INSERT INTO activity_publications(guild,board,playlist,owner,channel,message,bot) VALUES(?,?,?,?,?,?,?)
    ON CONFLICT(guild,board) DO UPDATE SET playlist=excluded.playlist,owner=excluded.owner,channel=excluded.channel,message=excluded.message,bot=excluded.bot`,
    ).run(...Object.values(row));
  else s.publicationBindings.set(board.id, row);
}
export function validatePublication(s, board, channel, message) {
  const db = registry(s),
    row = db
      ? db
          .prepare('SELECT * FROM activity_publications WHERE guild=? AND board=?')
          .get(s.config.guildId, board.id)
      : s.publicationBindings.get(board.id);
  const validIdentity =
    message?.id === board.mensagem &&
    message.channelId === channel.id &&
    message.guildId === s.config.guildId &&
    message.author?.id === s.client.user.id &&
    message.embeds?.some((card) => card.title?.startsWith('🎶 Playlist: '));
  const identity = expected(s, board, channel, message);
  // Só migra cards antigos após validar o marcador antigo completo. Um vínculo conflitante nunca usa fallback.
  const legacy =
    !row &&
    message.embeds?.some(
      (card) =>
        card.title?.startsWith('🎶 Playlist: ') &&
        card.description?.endsWith(`\n\nCódigo: **${board.id}**`),
    );
  ensure(
    validIdentity &&
      (row ? Object.keys(identity).every((key) => row[key] === identity[key]) : legacy),
    'A mensagem salva não é o cartão desta playlist publicado pelo Taverneiro. Nenhuma mensagem foi apagada.',
  );
  if (legacy) bindPublication(s, board, channel, message);
}

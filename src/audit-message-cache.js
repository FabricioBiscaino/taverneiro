/**
 * Cópias temporárias de mensagens auditadas, para análise após exclusão.
 * Respeita seleção do painel, voz e atendimentos privados. Não busca histórico.
 * SQLite guarda texto/metadados e BLOBs limitados; a retenção não apaga posts já enviados ao Discord.
 */
import { PermissionFlagsBits as P, GatewayIntentBits as G } from 'discord.js';
import { downloadHighlight, HIGHLIGHT_MAX_BYTES } from './highlight-media.js';
import { isCommandEnabled } from './command-visibility.js';

export const AUDIT_CACHE_LIMITS = Object.freeze({
  messages: 2500,
  storage: 256 * 1024 * 1024,
  downloads: 2,
  queue: 100,
});
export class AuditMessageCache {
  constructor(client, config, allowed, options = {}) {
    this.client = client;
    this.config = config;
    this.allowed = allowed;
    this.db = options.database?.db;
    this.fetcher = options.fetcher ?? fetch;
    this.clock = options.clock ?? Date.now;
    this.contentIntent = () =>
      options.messageContentEnabled ?? client.options?.intents?.has(G.MessageContent) ?? false;
    this.jobs = new Map();
    this.memory = new Map();
    this.active = 0;
    this.waiting = [];
    if (this.db)
      this.db.exec(`CREATE TABLE IF NOT EXISTS audit_message_cache (
      guild TEXT NOT NULL, message TEXT NOT NULL, channel TEXT NOT NULL, snapshot TEXT NOT NULL,
      expires INTEGER NOT NULL, PRIMARY KEY(guild,message));
      CREATE TABLE IF NOT EXISTS audit_message_media (
      guild TEXT NOT NULL,message TEXT NOT NULL,attachment TEXT NOT NULL,bytes BLOB NOT NULL,
      PRIMARY KEY(guild,message,attachment), FOREIGN KEY(guild,message)
      REFERENCES audit_message_cache(guild,message) ON DELETE CASCADE);`);
    this.prune();
    this.timer = setInterval(() => this.prune(), 300000);
    this.timer.unref();
  }
  enabled() {
    const c = this.config();
    return (
      !!c.canais?.auditoria &&
      isCommandEnabled(c, 'auditoria') &&
      c.auditoria?.ativo !== false &&
      !(c.auditoria?.tipos?.edicoes === false && c.auditoria?.tipos?.exclusoes === false) &&
      c.auditoria?.conteudoMensagens !== false
    );
  }
  prune() {
    if (!this.db) {
      for (const [key, row] of this.memory)
        if (!this.enabled() || row.expires <= this.clock()) this.memory.delete(key);
      return;
    }
    if (!this.enabled()) this.db.prepare('DELETE FROM audit_message_cache').run();
    else
      this.db
        .prepare(
          "DELETE FROM audit_message_cache WHERE expires<=? OR json_extract(snapshot,'$.observed')<=?",
        )
        .run(this.clock(), this.clock() - this.retention());
    this.db
      .prepare(
        'DELETE FROM audit_message_cache WHERE rowid IN (SELECT rowid FROM audit_message_cache ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET ?)',
      )
      .run(AUDIT_CACHE_LIMITS.messages);
  }
  async eligible(message) {
    if (
      !this.enabled() ||
      message.guildId !== this.config().guildId ||
      message.author?.bot ||
      message.channelId === this.config().canais.auditoria
    )
      return false;
    const ch =
      this.client.channels.cache?.get(message.channelId) ??
      message.channel ??
      (await this.client.channels.fetch(message.channelId).catch(() => null));
    if (!ch) return false;
    const chain = [ch];
    for (let depth = 0; depth < 3 && chain.at(-1)?.parentId; depth++) {
      const parentId = chain.at(-1).parentId;
      const parent =
        this.client.channels.cache?.get(parentId) ??
        (await this.client.channels.fetch(parentId).catch(() => null));
      chain.push(parent ?? { id: parentId });
    }
    if (chain.some((channel) => /^Taverneiro: atendimento \d+$/.test(channel.topic ?? '')))
      return false;
    // O vínculo persistido continua protegendo atendimentos cujo nome/tópico foi alterado.
    if (this.db && this.db.prepare("SELECT 1 FROM stores WHERE name='atividades'").get()) {
      for (const channel of chain) {
        const ticket = this.db
          .prepare(
            `SELECT 1 FROM stores,json_each(stores.value,'$.registros') r WHERE stores.name='atividades'
        AND json_extract(r.value,'$.tipo')='atendimento' AND json_extract(r.value,'$.canal')=? LIMIT 1`,
          )
          .get(channel.id);
        if (ticket) return false;
      }
    }
    const me = ch.guild?.members?.me;
    if (me && ch.permissionsFor && !ch.permissionsFor(me)?.has(P.ViewChannel)) return false;
    return this.allowed({ channelId: message.channelId, channel: ch });
  }
  read(id) {
    const guild = this.config().guildId;
    const row = this.db
      ? this.db
          .prepare('SELECT snapshot,expires FROM audit_message_cache WHERE guild=? AND message=?')
          .get(guild, id)
      : this.memory.get(id);
    const snap = row && row.expires > this.clock() ? JSON.parse(row.snapshot) : null;
    return snap && snap.observed + this.retention() > this.clock() ? snap : null;
  }
  retention() {
    return (
      Math.max(1, Math.min(168, Number(this.config().auditoria?.retencaoHoras) || 24)) * 3600000
    );
  }
  snapshot(message, previous = null) {
    const author = message.author;
    const content =
      typeof message.content === 'string' && (message.content || this.contentIntent())
        ? message.content.slice(0, 20000)
        : (previous?.content ?? '');
    const attachments = message.attachments
      ? [...message.attachments.values()].slice(0, 10).map((a) => ({
          id: a.id,
          name: String(a.name ?? 'anexo').slice(0, 150),
          size: a.size ?? 0,
          type: a.contentType ?? '',
          status: previous?.attachments.find((p) => p.id === a.id)?.status ?? 'não preservado',
          file: previous?.attachments.find((p) => p.id === a.id)?.file,
        }))
      : (previous?.attachments ?? []);
    return {
      id: message.id,
      guildId: message.guildId,
      channelId: message.channelId,
      author: author
        ? {
            id: author.id,
            username: author.username,
            globalName: author.globalName,
            bot: author.bot,
          }
        : (previous?.author ?? null),
      created: message.createdTimestamp ?? previous?.created,
      edited: message.editedTimestamp ?? previous?.edited,
      content,
      contentKnown:
        !!content ||
        (typeof message.content === 'string' && !message.partial && this.contentIntent()) ||
        previous?.contentKnown ||
        false,
      attachments,
      observed: this.clock(),
      embeds: message.embeds
        ? message.embeds.slice(0, 5).map((e) => ({
            title: String(e.title ?? '').slice(0, 200),
            description: String(e.description ?? '').slice(0, 500),
          }))
        : (previous?.embeds ?? []),
      stickers: message.stickers
        ? [...message.stickers.values()]
            .slice(0, 3)
            .map((x) => String(x.name ?? 'Figurinha').slice(0, 100))
        : (previous?.stickers ?? []),
    };
  }
  write(snap) {
    const expires = snap.observed + this.retention();
    if (this.db) {
      this.db
        .prepare(
          `INSERT INTO audit_message_cache(guild,message,channel,snapshot,expires) VALUES(?,?,?,?,?)
      ON CONFLICT(guild,message) DO UPDATE SET snapshot=excluded.snapshot,expires=excluded.expires`,
        )
        .run(snap.guildId, snap.id, snap.channelId, JSON.stringify(snap), expires);
      this.db
        .prepare(
          'DELETE FROM audit_message_cache WHERE rowid IN (SELECT rowid FROM audit_message_cache ORDER BY expires DESC,rowid DESC LIMIT -1 OFFSET ?)',
        )
        .run(AUDIT_CACHE_LIMITS.messages);
    } else {
      this.memory.set(snap.id, { snapshot: JSON.stringify(snap), expires });
      if (this.memory.size > AUDIT_CACHE_LIMITS.messages)
        this.memory.delete(this.memory.keys().next().value);
    }
  }
  capture(message) {
    if (!message.id) return Promise.resolve(null);
    if (message.guildId !== this.config().guildId) return Promise.resolve(null);
    if (this.jobs.size >= AUDIT_CACHE_LIMITS.queue && !this.jobs.has(message.id))
      return Promise.resolve(null);
    const prior = this.jobs.get(message.id) ?? Promise.resolve();
    const task = prior.catch(() => {}).then(() => this.captureNow(message));
    this.jobs.set(message.id, task);
    const clear = () => {
      if (this.jobs.get(message.id) === task) this.jobs.delete(message.id);
    };
    task.then(clear, clear);
    return task;
  }
  async captureNow(message) {
    this.prune();
    if (!(await this.eligible(message))) {
      this.remove(message.id);
      return null;
    }
    const snap = this.snapshot(message, this.read(message.id));
    this.write(snap);
    if (
      !this.db ||
      this.config().auditoria?.preservarAnexos === false ||
      this.config().auditoria?.tipos?.anexos === false
    )
      return snap;
    for (const a of snap.attachments) {
      if (
        this.db
          .prepare('SELECT 1 FROM audit_message_media WHERE guild=? AND message=? AND attachment=?')
          .get(snap.guildId, snap.id, a.id)
      ) {
        a.status = 'preservado';
        continue;
      }
      const original = message.attachments?.get(a.id);
      if (
        !original ||
        (!/^(image|video)\//.test(a.type) && !/\.(png|jpe?g|gif|webp|mp4|webm)$/i.test(a.name))
      ) {
        a.status = 'formato não preservado';
        continue;
      }
      if (!Number.isSafeInteger(a.size) || a.size <= 0 || a.size > HIGHLIGHT_MAX_BYTES) {
        a.status = 'acima do limite de 8 MiB';
        continue;
      }
      if (this.waiting.length >= AUDIT_CACHE_LIMITS.queue) {
        a.status = 'fila de cópia cheia';
        continue;
      }
      await this.acquire();
      try {
        if (!(await this.eligible(message))) {
          this.remove(message.id);
          return null;
        }
        const media = await downloadHighlight(original, this.fetcher);
        if (!(await this.eligible(message))) {
          this.remove(message.id);
          return null;
        }
        const used = this.db
          .prepare('SELECT COALESCE(SUM(length(bytes)),0) total FROM audit_message_media')
          .get().total;
        if (used + media.bytes.length > AUDIT_CACHE_LIMITS.storage) {
          a.status = 'limite do armazenamento temporário';
          continue;
        }
        a.file = `auditoria-${snap.id}-${a.id}.${media.extension}`;
        a.type = media.mime;
        a.status = 'preservado';
        this.db
          .prepare(
            'INSERT OR REPLACE INTO audit_message_media(guild,message,attachment,bytes) VALUES(?,?,?,?)',
          )
          .run(snap.guildId, snap.id, a.id, media.bytes);
      } catch (error) {
        a.status = error.message?.includes('Anexo não reconhecido')
          ? 'formato não suportado para cópia (PNG, JPG, GIF, WEBP, MP4 ou WEBM)'
          : 'não foi possível copiar antes da exclusão';
      } finally {
        this.release();
      }
      this.write(snap);
    }
    this.write(snap);
    return snap;
  }
  async acquire() {
    if (this.active >= AUDIT_CACHE_LIMITS.downloads)
      await new Promise((resolve) => this.waiting.push(resolve));
    else this.active++;
  }
  release() {
    const next = this.waiting.shift();
    if (next) next();
    else this.active--;
  }
  async get(message) {
    while (this.jobs.has(message.id)) await this.jobs.get(message.id).catch(() => {});
    if (!(await this.eligible(message))) {
      this.remove(message.id);
      return null;
    }
    return this.read(message.id) ?? this.snapshot(message);
  }
  files(snapshot) {
    if (!this.db || !snapshot) return [];
    if (
      this.config().auditoria?.preservarAnexos === false ||
      this.config().auditoria?.tipos?.anexos === false
    ) {
      for (const a of snapshot.attachments)
        if (a.status === 'preservado') a.status = 'preservação de anexos desativada';
      return [];
    }
    const files = [];
    for (const a of snapshot.attachments) {
      if (a.status !== 'preservado' || !a.file) continue;
      const row = this.db
        .prepare(
          'SELECT bytes FROM audit_message_media WHERE guild=? AND message=? AND attachment=?',
        )
        .get(snapshot.guildId, snapshot.id, a.id);
      if (row)
        files.push({ attachment: Buffer.from(row.bytes), name: a.file, type: a.type, id: a.id });
      else a.status = 'cópia removida ou expirada do armazenamento temporário';
    }
    return files;
  }
  remove(id) {
    if (this.db)
      this.db
        .prepare('DELETE FROM audit_message_cache WHERE guild=? AND message=?')
        .run(this.config().guildId, id);
    else this.memory.delete(id);
  }
  markDeleted(snapshot, bulk) {
    snapshot.deletedAt ??= this.clock();
    snapshot.bulkDeletion = bulk;
    snapshot.auditPending = true;
    snapshot.auditAttempts = (snapshot.auditAttempts ?? 0) + 1;
    snapshot.auditNext =
      this.clock() + Math.min(900000, 60000 * 2 ** Math.min(snapshot.auditAttempts - 1, 4));
    this.write(snapshot);
  }
  pending() {
    this.prune();
    if (!this.enabled() || !this.db) return [];
    return this.db
      .prepare(
        "SELECT snapshot FROM audit_message_cache WHERE guild=? AND json_extract(snapshot,'$.auditPending')=1 AND json_extract(snapshot,'$.auditNext')<=? LIMIT 20",
      )
      .all(this.config().guildId, this.clock())
      .map((r) => JSON.parse(r.snapshot));
  }
  async stop() {
    clearInterval(this.timer);
    await Promise.allSettled([...this.jobs.values()]);
  }
}

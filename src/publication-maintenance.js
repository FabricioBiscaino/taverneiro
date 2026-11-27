/**
 * Mensagem única da música e limpeza das publicações do próprio Taverneiro.
 * Referências ficam no SQLite; falha de acesso nunca autoriza recriar ou apagar por aproximação.
 * Não remove conversas de membros, posts de outros bots ou o registro nativo do Discord.
 */
import { isCommandEnabled } from './command-visibility.js';

export const AUDIT_MESSAGE_RETENTION_MS = 48 * 3600000;
export const UNDATED_PROMOTION_RETENTION_MS = 24 * 3600000;
const missingMessage = (error) => Number(error?.code) === 10008;
const ownMessage = (message, bot) => !!bot && message?.author?.id === bot && !message.webhookId;
const auditMessage = (message) =>
  message.embeds?.some(
    (card) =>
      card.title?.startsWith('🧾 ') && card.footer?.text?.endsWith(' • auditoria da equipe'),
  );
const musicMessage = (message) =>
  typeof message.content === 'string' &&
  message.components?.some((row) =>
    row.components?.some((button) => (button.customId ?? button.custom_id) === 'musica:fila'),
  );

// Usa apenas prazo explícito. Sair da lista de destaques da loja não prova encerramento.
export function promotionExpiry(item) {
  if (Number.isFinite(item?.expiresAt) && item.expiresAt > 0) return item.expiresAt;
  const timestamp = /^<t:(\d{1,12}):[fFRdDtT]>$/.exec(item?.end ?? '');
  if (timestamp) return Number(timestamp[1]) * 1000;
  if (item?.source === 'GamerPower' && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(item.end)) {
    const value = Date.parse(item.end.replace(' ', 'T') + 'Z');
    if (Number.isFinite(value)) return value;
  }
  return null;
}

function promotionCard(message) {
  return message.embeds?.find((card) => {
    if (!card.title?.startsWith('🏷️ ') || !card.description?.includes('**Validade da oferta:** '))
      return false;
    try {
      const url = new URL(card.url);
      return (
        url.protocol === 'https:' &&
        ['store.steampowered.com', 'store.epicgames.com', 'www.gamerpower.com'].includes(
          url.hostname,
        )
      );
    } catch {
      return false;
    }
  });
}

function cardExpiry(card) {
  const end = card.description.split('**Validade da oferta:** ')[1]?.split('\n')[0];
  return promotionExpiry({
    end,
    source: card.footer?.text?.startsWith('Fonte: GamerPower.com') ? 'GamerPower' : '',
  });
}

function promotionRemovalAt(card, message, publishedAt) {
  const explicit = cardExpiry(card);
  if (explicit) return explicit;
  // Conta da publicação original, nunca da descoberta, reinício ou tentativa de exclusão.
  const created =
    Number.isFinite(message.createdTimestamp) && message.createdTimestamp > 0
      ? message.createdTimestamp
      : publishedAt;
  return Number.isFinite(created) && created > 0 ? created + UNDATED_PROMOTION_RETENTION_MS : null;
}

export class PublicationMaintenance {
  constructor(
    client,
    config,
    store = { data: {}, save() {} },
    log = console.error,
    now = Date.now,
  ) {
    this.client = client;
    this.config = config;
    this.store = store;
    this.log = log;
    this.now = now;
    this.musicJobs = new Map();
    this.musicCards = new Map();
    this.job = null;
    this.stopped = false;
    this.timer = null;
  }
  enabled(kind, channelId, automatic = true) {
    const cfg = this.config.data;
    return (
      !this.stopped &&
      isCommandEnabled(cfg, kind) &&
      (!automatic || kind === 'musica' || cfg[kind]?.ativo !== false) &&
      channelId ===
        (kind === 'musica' ? cfg.canais.comandos || cfg.canais.musica : cfg.canais[kind])
    );
  }
  validChannel(channel) {
    return channel?.isTextBased() && channel.guildId === this.config.data.guildId;
  }
  removeMusic(session, current = () => true) {
    const key = `${this.config.data.guildId}:${session.textId}`;
    const ref = this.musicCards.get(key) ?? this.store.data.musicaCartoes?.[key];
    // Persiste antes de aguardar a API, inclusive para retomar depois de desligar o bot.
    if (ref && this.enabled('musica', session.textId) && current()) {
      ref.pendingRemoval = true;
      (this.store.data.musicaCartoes ??= {})[key] = ref;
      try {
        this.store.save();
      } catch (error) {
        return Promise.reject(error);
      }
    }
    return this.music(session, null, current);
  }
  music(session, payload, current = () => true) {
    const guild = this.config.data.guildId;
    const key = `${guild}:${session.textId}`;
    const task = (this.musicJobs.get(key) ?? Promise.resolve())
      .catch(() => {})
      .then(async () => {
        const allowed = () =>
          this.config.data.guildId === guild && this.enabled('musica', session.textId) && current();
        if (!allowed()) return;
        const channel = await this.client.channels.fetch(session.textId);
        if (!this.validChannel(channel) || !allowed()) return;
        const bot = this.client.user?.id;
        if (!bot) return;
        const cards = (this.store.data.musicaCartoes ??= {});
        let ref = this.musicCards.get(key) ?? cards[key];
        let message;
        if (ref?.bot === bot && ref.guild === channel.guildId && ref.channel === channel.id) {
          try {
            message = await channel.messages.fetch(ref.message);
          } catch (error) {
            // Somente mensagem realmente removida permite criar uma substituta.
            if (!missingMessage(error)) throw error;
          }
          if (message && !ownMessage(message, bot))
            throw new Error('A mensagem de música não pertence ao Taverneiro.');
        } else if (!ref) {
          // Migra o último aviso da versão anterior sem editar respostas de comandos ou outros bots.
          const recent = await channel.messages.fetch({ limit: 100 });
          message = [...recent.values()]
            .filter((m) => ownMessage(m, bot) && musicMessage(m))
            .sort((a, b) => b.createdTimestamp - a.createdTimestamp)[0];
        }
        if (!allowed()) return;
        if (payload === null) {
          if (message) {
            ref = {
              guild: channel.guildId,
              channel: channel.id,
              message: message.id,
              bot,
              pendingRemoval: true,
            };
            cards[key] = ref;
            this.musicCards.set(key, ref);
            this.store.save();
            try {
              await message.delete();
            } catch (error) {
              if (!missingMessage(error)) throw error;
            }
          }
          delete cards[key];
          this.musicCards.delete(key);
          this.store.save();
          return;
        }
        if (message) await message.edit(payload);
        else message = await channel.send(payload);
        ref = { guild: channel.guildId, channel: channel.id, message: message.id, bot };
        this.musicCards.set(key, ref);
        cards[key] = ref;
        this.store.save();
        return message;
      });
    this.musicJobs.set(key, task);
    task
      .finally(() => {
        if (this.musicJobs.get(key) === task) this.musicJobs.delete(key);
      })
      .catch(() => {});
    return task;
  }
  async publishPromotion(channel, item, payload) {
    if (!this.enabled('promocoes', channel.id, false) || !this.validChannel(channel)) return null;
    const expiresAt = promotionExpiry(item);
    if (expiresAt && expiresAt <= this.now()) return null;
    const sentAt = this.now();
    const message = await channel.send(payload);
    if (message?.id) {
      const publishedAt =
        Number.isFinite(message.createdTimestamp) && message.createdTimestamp > 0
          ? message.createdTimestamp
          : sentAt;
      (this.store.data.promocoes ??= {})[message.id] = {
        guild: channel.guildId,
        channel: channel.id,
        bot: this.client.user.id,
        publishedAt,
        expiresAt: expiresAt ?? publishedAt + UNDATED_PROMOTION_RETENTION_MS,
      };
      this.store.save();
    }
    return message;
  }
  async sweep(kind) {
    const channelId = this.config.data.canais[kind];
    if (!channelId || !this.enabled(kind, channelId)) return;
    const channel = await this.client.channels.fetch(channelId);
    if (!this.validChannel(channel) || !channel.messages?.fetch || !this.enabled(kind, channelId))
      return;
    const bot = this.client.user?.id;
    if (!bot) return;
    const guild = channel.guildId;
    const allowed = () => this.config.data.guildId === guild && this.enabled(kind, channelId);
    let removed = 0;
    const promotions = (this.store.data.promocoes ??= {});
    if (kind === 'promocoes') {
      for (const [id, ref] of Object.entries(promotions)) {
        if (removed >= 25 || !allowed()) break;
        if (
          ref.bot !== bot ||
          ref.guild !== guild ||
          ref.channel !== channelId ||
          !(ref.expiresAt > 0 && ref.expiresAt <= this.now())
        )
          continue;
        try {
          const message = await channel.messages.fetch(id);
          if (!ownMessage(message, bot) || !promotionCard(message)) continue;
          const updatedExpiry = promotionRemovalAt(
            promotionCard(message),
            message,
            ref.publishedAt,
          );
          if (!updatedExpiry) continue;
          if (updatedExpiry && updatedExpiry > this.now()) {
            ref.expiresAt = updatedExpiry;
            this.store.save();
            continue;
          }
          if (!allowed()) return;
          await message.delete();
        } catch (error) {
          if (!missingMessage(error)) throw error;
        }
        delete promotions[id];
        this.store.save();
        removed++;
      }
    }
    if (removed >= 25 || !allowed()) return;
    // Varredura paginada também encontra posts anteriores à atualização. Sem limite de 14 dias:
    // apaga individualmente apenas os cards reconhecidos, até 25 por ciclo para não sobrecarregar.
    const cursors = (this.store.data.varreduras ??= {}),
      key = `${guild}:${bot}:${kind}:${channelId}`;
    const before = cursors[key];
    const batch = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
    const rows = [...batch.values()].sort((a, b) => (BigInt(a.id) > BigInt(b.id) ? -1 : 1));
    if (!allowed()) return;
    let processed = 0;
    for (const message of rows) {
      if (removed >= 25 || !allowed()) break;
      let expired = false;
      if (ownMessage(message, bot)) {
        if (kind === 'auditoria')
          expired =
            auditMessage(message) &&
            message.createdTimestamp <= this.now() - AUDIT_MESSAGE_RETENTION_MS;
        else {
          const card = promotionCard(message);
          if (card) {
            const expiresAt = promotionRemovalAt(card, message);
            if (expiresAt) {
              promotions[message.id] = { guild, channel: channelId, bot, expiresAt };
              this.store.save();
              expired = expiresAt <= this.now();
            }
          }
        }
      }
      if (expired) {
        if (!allowed()) break;
        try {
          await message.delete();
        } catch (error) {
          if (!missingMessage(error)) throw error;
        }
        if (kind === 'promocoes') delete promotions[message.id];
        removed++;
      }
      cursors[key] = message.id;
      this.store.save();
      processed++;
    }
    if (processed === rows.length && rows.length < 100) {
      delete cursors[key];
      this.store.save();
    }
  }
  tick() {
    if (this.job || this.stopped) return this.job ?? Promise.resolve();
    const task = (async () => {
      for (const kind of ['promocoes', 'auditoria']) {
        try {
          await this.sweep(kind);
        } catch (error) {
          this.log(error);
        }
      }
      for (const [key, ref] of Object.entries(this.store.data.musicaCartoes ?? {}).slice(0, 10)) {
        if (
          ref.pendingRemoval &&
          ref.bot === this.client.user?.id &&
          ref.guild === this.config.data.guildId
        ) {
          try {
            await this.removeMusic(
              { textId: ref.channel },
              () => this.store.data.musicaCartoes?.[key]?.pendingRemoval === true,
            );
          } catch (error) {
            this.log(error);
          }
        }
      }
    })();
    this.job = task;
    task
      .finally(() => {
        this.job = null;
      })
      .catch(() => {});
    return task;
  }
  start() {
    if (this.timer) return;
    this.stopped = false;
    void this.tick();
    this.timer = setInterval(() => void this.tick(), 60000);
    this.timer.unref();
  }
  async stop() {
    this.stopped = true;
    clearInterval(this.timer);
    this.timer = null;
    await Promise.allSettled([this.job, ...this.musicJobs.values()].filter(Boolean));
  }
}

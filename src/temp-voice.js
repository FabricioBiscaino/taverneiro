import { findPublicRecord } from './activity-codes.js';
/**
 * Criação, controles e limpeza das mesas temporárias registradas.
 * Não altere salas não registradas pelo bot; permissões padrão e moderação devem ser preservadas.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import {
  Events,
  ChannelType,
  PermissionFlagsBits as P,
  PermissionsBitField,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { UserError, embed, text } from './utils.js';
import { mesaSettings, migrateMesas, validateMesaSettings } from './temp-voice-settings.js';
import { isCommandEnabled } from './command-visibility.js';

const requireThat = (condition, message) => {
  if (!condition) throw new UserError(message);
};
const voiceRights = [P.ViewChannel, P.Connect, P.ManageChannels, P.ManageRoles, P.MoveMembers];
const rightNames = new Map([
  [P.ViewChannel, 'Ver canal'],
  [P.Connect, 'Conectar'],
  [P.Speak, 'Falar'],
  [P.ManageChannels, 'Gerenciar canais'],
  [P.ManageRoles, 'Gerenciar cargos/permissões'],
  [P.MoveMembers, 'Mover membros'],
]);
const missingRights = (permissions, rights) =>
  rights.filter((right) => !permissions?.has(right)).map((right) => rightNames.get(right));
const missingChannel = (error) => error.code === 10003;

export class TempVoiceService {
  constructor(
    client,
    configStore,
    store,
    activities,
    community,
    log = console.error,
    { clock = Date.now, schedule = setTimeout, unschedule = clearTimeout } = {},
  ) {
    this.client = client;
    this.configStore = configStore;
    this.store = store;
    this.activities = activities;
    this.community = community;
    this.log = log;
    this.clock = clock;
    this.schedule = schedule;
    this.unschedule = unschedule;
    this.timers = new Map();
    this.generations = new Map();
    this.locks = new Map();
    this.tasks = new Set();
    this.lastCreate = new Map();
    this.stopped = true;
    this.store.data.salas ??= {};
    migrateMesas(this.configStore.data);
    client.on(Events.VoiceStateUpdate, (before, after) => this.onVoice(before, after));
    client.on(Events.ChannelDelete, (channel) => {
      if (channel.guildId === this.config.guildId && this.rooms[channel.id])
        this.track(
          this.lock('sala:' + channel.id, async () => {
            const row = this.rooms[channel.id];
            if (row) {
              this.unlinkOrigin(row);
              this.forget(channel.id);
            }
          }),
        );
    });
    client.on(Events.ShardDisconnect, () => this.clearTimers());
    client.on(Events.ShardReconnecting, () => this.clearTimers());
    client.on(Events.ShardResume, () => {
      if (this.enabled()) this.track(this.reconcile(true));
    });
  }
  get config() {
    return this.configStore.data;
  }
  get settings() {
    return mesaSettings(this.config);
  }
  get rooms() {
    return this.store.data.salas;
  }
  save() {
    this.store.save();
  }
  enabled() {
    try {
      validateMesaSettings(this.settings);
      return !this.stopped && isCommandEnabled(this.config, 'mesa') && this.settings.ativo;
    } catch {
      return false;
    }
  }
  assertEnabled() {
    requireThat(
      this.enabled(),
      'As mesas temporárias estão desativadas. A equipe pode configurar com /mesa preparar ou pelo painel.',
    );
  }
  staff(member) {
    return (
      member.id === member.guild.ownerId ||
      member.permissions?.any([P.ManageGuild, P.ManageChannels, P.ModerateMembers])
    );
  }
  manager(i) {
    requireThat(
      i.guildId === this.config.guildId &&
        i.guild.id === this.config.guildId &&
        i.memberPermissions?.has(P.ManageGuild),
      'Somente a equipe com Gerenciar servidor nesta comunidade pode configurar as mesas.',
    );
  }
  async member(i) {
    const member = await i.guild.members.fetch(i.user.id);
    requireThat(
      !member.user.bot && !member.pending && !member.isCommunicationDisabled?.(),
      'Conclua a triagem e aguarde terminar o tempo de espera antes de usar as mesas.',
    );
    return member;
  }
  lock(key, fn) {
    const previous = this.locks.get(key) ?? Promise.resolve(),
      task = previous.catch(() => {}).then(fn);
    this.locks.set(key, task);
    task.then(
      () => {
        if (this.locks.get(key) === task) this.locks.delete(key);
      },
      () => {
        if (this.locks.get(key) === task) this.locks.delete(key);
      },
    );
    return task;
  }
  track(promise) {
    const task = Promise.resolve(promise)
      .catch((error) =>
        this.log(
          new Error(
            `Mesas: ${error instanceof UserError ? error.message : 'operação indisponível (' + (error.code ?? 'rede') + ')'}`,
          ),
        ),
      )
      .finally(() => this.tasks.delete(task));
    this.tasks.add(task);
    return task;
  }
  cancel(id) {
    const timer = this.timers.get(id);
    if (timer) this.unschedule(timer);
    this.timers.delete(id);
    this.generations.set(id, (this.generations.get(id) ?? 0) + 1);
  }
  clearTimers() {
    for (const id of [...this.timers.keys()]) this.cancel(id);
  }
  forget(id) {
    this.cancel(id);
    delete this.rooms[id];
    this.generations.delete(id);
    this.save();
  }
  async channel(id) {
    try {
      return await this.client.channels.fetch(id, { force: true });
    } catch (error) {
      if (missingChannel(error)) return null;
      throw error;
    }
  }
  safeRoom(channel, row) {
    return (
      channel?.id === row.id &&
      channel.guildId === this.config.guildId &&
      row.guildId === this.config.guildId &&
      channel.type === ChannelType.GuildVoice &&
      channel.parentId === row.categoriaId &&
      channel.id !== this.settings.entradaId
    );
  }
  occupancy(channel) {
    requireThat(
      Number.isInteger(channel.members?.size),
      'Não consegui confirmar a ocupação da mesa. A exclusão será tentada novamente.',
    );
    return channel.members.size;
  }
  arm(row) {
    this.cancel(row.id);
    if (!this.enabled()) return;
    const now = this.clock();
    if (row.vaziaDesde == null && !(row.aguardandoEntradaAte > now)) row.vaziaDesde = now;
    const deadline = Math.max(
      row.vaziaDesde == null
        ? row.aguardandoEntradaAte
        : row.vaziaDesde + this.settings.apagarAposSegundos * 1000,
      row.tentarApos ?? 0,
    );
    const generation = this.generations.get(row.id);
    const timer = this.schedule(
      () => {
        if (this.generations.get(row.id) !== generation) return;
        this.timers.delete(row.id);
        this.track(this.lock('sala:' + row.id, () => this.expire(row.id, generation)));
      },
      Math.max(0, deadline - now),
    );
    timer.unref?.();
    this.timers.set(row.id, timer);
  }
  retry(row, error) {
    if (!this.rooms[row.id] || !this.enabled()) return;
    row.falhas = Math.min(6, (row.falhas ?? 0) + 1);
    row.tentarApos = this.clock() + Math.min(60000, 5000 * 2 ** (row.falhas - 1));
    this.save();
    this.log(
      new Error(`Mesas: limpeza adiada; confira o acesso do bot (código ${error.code ?? 'rede'}).`),
    );
    this.arm(row);
  }
  async expire(id, generation) {
    const row = this.rooms[id];
    if (!row || !this.enabled() || this.generations.get(id) !== generation) return;
    try {
      const guild = this.client.guilds.cache.get(this.config.guildId);
      requireThat(
        guild && guild.available !== false && this.client.isReady(),
        'Aguarde a conexão da comunidade antes da limpeza.',
      );
      const channel = await this.channel(id);
      if (!channel || !this.safeRoom(channel, row)) {
        if (!channel) this.unlinkOrigin(row);
        this.forget(id);
        return;
      }
      if (!this.enabled() || this.generations.get(id) !== generation) return;
      if (this.occupancy(channel) > 0) {
        row.vaziaDesde = null;
        row.aguardandoEntradaAte = 0;
        row.tentarApos = 0;
        this.cancel(id);
        this.save();
        return;
      }
      if (row.vaziaDesde == null) {
        row.aguardandoEntradaAte = 0;
        row.vaziaDesde = this.clock();
        this.save();
        this.arm(row);
        return;
      }
      if (
        this.clock() < row.vaziaDesde + this.settings.apagarAposSegundos * 1000 ||
        row.tentarApos > this.clock()
      ) {
        this.arm(row);
        return;
      }
      requireThat(
        channel.deletable !== false,
        'O bot precisa de Gerenciar canais para encerrar a mesa.',
      );
      if (this.occupancy(channel) || !this.enabled() || this.generations.get(id) !== generation)
        return;
      await channel.delete('Mesa temporária vazia pelo prazo configurado em segundos');
      this.unlinkOrigin(row);
      this.forget(id);
    } catch (error) {
      this.retry(row, error);
    }
  }
  async touch(id, { reset = false, confirmedExit = false } = {}) {
    return this.lock('sala:' + id, async () => {
      const row = this.rooms[id];
      if (!row) return;
      if (!this.enabled()) {
        this.cancel(id);
        return;
      }
      try {
        const channel = await this.channel(id);
        if (!channel || !this.safeRoom(channel, row)) {
          if (!channel) this.unlinkOrigin(row);
          this.forget(id);
          return;
        }
        if (this.occupancy(channel)) {
          const waitingForOwner =
            row.preparando ||
            (row.aguardandoEntradaAte > this.clock() &&
              !confirmedExit &&
              !channel.members.has(row.donoId));
          this.cancel(id);
          row.vaziaDesde = null;
          if (!waitingForOwner) row.aguardandoEntradaAte = 0;
          row.tentarApos = 0;
          row.falhas = 0;
          if (!waitingForOwner && !channel.members.has(row.donoId)) {
            const successor = [...channel.members.values()].find(
              (member) =>
                !member.user.bot && !member.pending && !member.isCommunicationDisabled?.(),
            );
            if (successor) {
              await channel.permissionOverwrites.edit(
                successor.id,
                { ViewChannel: true, Connect: true },
                { reason: 'Novo responsável pela mesa temporária' },
              );
              row.donoId = successor.id;
            }
          }
          this.save();
          return;
        }
        if (confirmedExit || reset) row.aguardandoEntradaAte = 0;
        if (reset) {
          row.vaziaDesde = null;
          row.tentarApos = 0;
          row.falhas = 0;
        }
        if (row.vaziaDesde == null && !(row.aguardandoEntradaAte > this.clock()))
          row.vaziaDesde = this.clock();
        this.save();
        this.arm(row);
      } catch (error) {
        this.retry(row, error);
      }
    });
  }
  onVoice(before, after) {
    if (
      !this.enabled() ||
      after.guild.id !== this.config.guildId ||
      before.channelId === after.channelId
    )
      return;
    if (after.channelId && this.rooms[after.channelId]) this.cancel(after.channelId);
    for (const id of new Set([before.channelId, after.channelId]))
      if (id && this.rooms[id])
        this.track(this.touch(id, { confirmedExit: before.channelId === id }));
    if (after.channelId === this.settings.entradaId && after.member && !after.member.user.bot)
      this.track(this.create(after.member, { automatic: true }));
  }
  async reconcile(reset = false) {
    if (!this.enabled()) {
      this.clearTimers();
      return;
    }
    for (const id of Object.keys(this.rooms)) await this.touch(id, { reset });
  }
  async start() {
    this.stopped = false;
    await this.reconcile(true);
  }
  async stop() {
    this.stopped = true;
    this.clearTimers();
    while (this.tasks.size || this.locks.size)
      await Promise.allSettled([...this.tasks, ...this.locks.values()]);
  }
  async validateChannels(guild, settings) {
    validateMesaSettings(settings);
    const category = await this.channel(settings.categoriaId),
      entry = await this.channel(settings.entradaId),
      me = guild.members.me ?? (await guild.members.fetchMe());
    requireThat(
      category?.guildId === guild.id && category.type === ChannelType.GuildCategory,
      'Escolha uma categoria da comunidade para as mesas.',
    );
    requireThat(
      entry?.guildId === guild.id &&
        entry.type === ChannelType.GuildVoice &&
        entry.id !== guild.afkChannelId &&
        !this.rooms[entry.id],
      'Escolha uma sala de voz fixa para Criar mesa, diferente de Ausentes e das mesas temporárias.',
    );
    for (const channel of [category, entry])
      requireThat(
        channel.permissionsFor(guild.roles.everyone)?.has([P.ViewChannel, P.Connect, P.Speak]),
        'A categoria e a entrada das mesas precisam permitir Ver canal, Conectar e Falar aos membros.',
      );
    for (const [permissions, rights, label] of [
      [me.permissions, voiceRights, 'no cargo do Taverneiro no servidor'],
      [category.permissionsFor(me), voiceRights, `na categoria ${text(category.name)}`],
      [
        entry.permissionsFor(me),
        [P.ViewChannel, P.Connect, P.MoveMembers],
        `na entrada ${text(entry.name)}`,
      ],
    ]) {
      const missing = missingRights(permissions, rights);
      requireThat(!missing.length, `Mesas: falta ${missing.join(', ')} ${label}.`);
    }
    return { category, entry, me };
  }
  async diagnose(i) {
    this.manager(i);
    await i.guild.roles.fetch?.();
    const settings = this.settings,
      me = await i.guild.members.fetchMe({ force: true }),
      lines = [];
    lines.push(
      `${this.stopped ? '❌' : '✅'} Serviço de voz: ${this.stopped ? 'ainda não iniciado; reinicie o bot' : 'iniciado'}`,
    );
    lines.push(
      `${isCommandEnabled(this.config, 'mesa') ? '✅' : '❌'} Comando /mesa habilitado no painel`,
    );
    lines.push(
      `${settings.ativo ? '✅' : '❌'} Criação automática ${settings.ativo ? 'ativada' : 'pausada'}`,
    );
    try {
      validateMesaSettings(settings);
    } catch (error) {
      lines.push('❌ ' + error.message);
    }
    const check = (label, permissions, rights) => {
      const missing = missingRights(permissions, rights);
      lines.push(
        `${missing.length ? '❌' : '✅'} ${label}: ${missing.length ? 'falta ' + missing.join(', ') : 'permissões necessárias liberadas'}`,
      );
    };
    check('Cargo do Taverneiro no servidor', me.permissions, voiceRights);
    for (const [id, label, type, rights] of [
      [settings.categoriaId, 'Categoria', ChannelType.GuildCategory, voiceRights],
      [
        settings.entradaId,
        'Entrada Criar mesa',
        ChannelType.GuildVoice,
        [P.ViewChannel, P.Connect, P.MoveMembers],
      ],
    ]) {
      if (!id) {
        lines.push(`❌ ${label}: não configurada; use /mesa preparar`);
        continue;
      }
      let channel;
      try {
        channel = await this.channel(id);
      } catch (error) {
        if ([50001, 50013].includes(error.code)) {
          lines.push(
            `❌ ${label}: o Discord recusou acesso ao destino (código ${error.code}); confira Ver canal.`,
          );
          continue;
        }
        throw error;
      }
      if (!channel || channel.guildId !== i.guildId || channel.type !== type) {
        lines.push(`❌ ${label}: destino removido ou incompatível`);
        continue;
      }
      lines.push(`${label}: <#${id}>`);
      check(label, channel.permissionsFor(me), rights);
      check(`${label} — acesso dos membros`, channel.permissionsFor(i.guild.roles.everyone), [
        P.ViewChannel,
        P.Connect,
        P.Speak,
      ]);
      if (type === ChannelType.GuildVoice)
        lines.push(`Contas conectadas à entrada: ${channel.members.size}`);
    }
    lines.push(
      `Prazo de exclusão: ${settings.apagarAposSegundos} segundo(s). Salas registradas: ${Object.keys(this.rooms).length}/${settings.limiteSalas}.`,
    );
    if (this.lastCreationFailure) lines.push('Última recusa: ' + this.lastCreationFailure);
    return lines.join('\n');
  }
  async creationStep(stage, fn) {
    try {
      return await fn();
    } catch (error) {
      if (error.code !== 50013 && error.code !== 50001) throw error;
      this.lastCreationFailure = `O Discord recusou permissão para ${stage} (código ${error.code}). Confira os bloqueios da categoria e do canal; use /mesa diagnostico para ver os acessos.`;
      throw new UserError(this.lastCreationFailure);
    }
  }
  async applyAccess(channel, desired) {
    for (const row of desired) {
      const current = channel.permissionOverwrites.cache.get(row.id),
        allow = current?.allow.bitfield ?? 0n,
        deny = current?.deny.bitfield ?? 0n;
      const patch = {};
      for (const [name, bit] of Object.entries(P))
        if ((allow & bit) !== (row.allow & bit) || (deny & bit) !== (row.deny & bit))
          patch[name] = (row.allow & bit) !== 0n ? true : (row.deny & bit) !== 0n ? false : null;
      if (Object.keys(patch).length)
        await this.creationStep('ajustar o acesso à mesa ' + text(channel.name), () =>
          channel.permissionOverwrites.edit(row.id, patch, {
            type: row.type,
            reason: 'Acessos específicos da mesa temporária; demais regras herdadas da categoria',
          }),
        );
    }
  }
  async configure(i, patch) {
    this.manager(i);
    const next = validateMesaSettings({ ...this.settings, ...patch });
    if (next.ativo) await this.validateChannels(i.guild, next);
    this.config.mesas = next;
    this.configStore.save();
    this.clearTimers();
    await this.reconcile(true);
    return `🍻 Mesas ${next.ativo ? 'ativadas' : 'pausadas'}. Prazo: **${next.apagarAposSegundos} segundo(s)** após a sala ficar vazia. A contagem das salas vazias foi reiniciada. Categoria: ${next.categoriaId ? '<#' + next.categoriaId + '>' : 'não definida'}; entrada: ${next.entradaId ? '<#' + next.entradaId + '>' : 'não definida'}.`;
  }
  async prepare(i) {
    this.manager(i);
    return this.lock('criar', async () => {
      const me = i.guild.members.me ?? (await i.guild.members.fetchMe());
      requireThat(
        me.permissions.has(voiceRights),
        'Para preparar mesas, permita Gerenciar canais, Gerenciar cargos/permissões, Mover membros, Ver canais e Conectar ao Taverneiro.',
      );
      let category = this.settings.categoriaId
        ? await this.channel(this.settings.categoriaId)
        : null;
      let entry = this.settings.entradaId ? await this.channel(this.settings.entradaId) : null;
      if (category)
        requireThat(
          category.guildId === i.guildId && category.type === ChannelType.GuildCategory,
          'Confira a categoria configurada no painel.',
        );
      category ??= await i.guild.channels.create({
        name: '🍻 MESAS TEMPORÁRIAS',
        type: ChannelType.GuildCategory,
        permissionOverwrites: [{ id: i.guildId, allow: [P.ViewChannel, P.Connect, P.Speak] }],
        reason: 'Categoria de mesas temporárias solicitada pela equipe',
      });
      this.config.mesas = { ...this.settings, categoriaId: category.id };
      this.configStore.save();
      entry ??= await i.guild.channels.create({
        name: '➕・Criar mesa',
        type: ChannelType.GuildVoice,
        parent: category.id,
        reason: 'Entrada das mesas temporárias solicitada pela equipe',
      });
      return this.configure(i, { categoriaId: category.id, entradaId: entry.id, ativo: true });
    });
  }
  origin(member, options) {
    if (!options.origem && !options.codigo) return null;
    requireThat(
      ['grupo', 'campeonato', 'agenda'].includes(options.origem) &&
        /^[1-9]\d{0,8}$/.test(options.codigo ?? ''),
      'Informe a origem e o código da atividade.',
    );
    requireThat(
      isCommandEnabled(this.config, options.origem),
      'A função de origem está desativada no painel.',
    );
    const record = findPublicRecord(
      this.activities?.store.data ?? {},
      options.origem,
      options.codigo,
      this.config.guildId,
    );
    requireThat(
      record?.guildId === this.config.guildId &&
        record.tipo === options.origem &&
        !['cancelado', 'rascunho'].includes(record.status),
      'Atividade não encontrada, cancelada ou ainda não publicada.',
    );
    requireThat(
      !(record.tipo === 'grupo' && record.versaoGrupo === 3),
      'Este grupo já possui sala própria. Entre pelo card do grupo; não crie outra mesa para ele.',
    );
    let participants = [],
      match = '';
    if (record.tipo === 'grupo') participants = record.inscritos ?? [];
    if (record.tipo === 'agenda')
      participants = Object.entries(record.presencas ?? {})
        .filter(([, choice]) => choice === 'sim')
        .map(([id]) => id);
    if (record.tipo === 'campeonato') {
      const selected = record.rodadas?.flat().find((row) => row.id === options.confronto);
      requireThat(
        selected && !selected.vencedor && selected.jogadores.length === 2,
        'Escolha um confronto pendente, por exemplo R1M1, com dois jogadores.',
      );
      participants = selected.jogadores;
      match = ':' + selected.id;
    }
    requireThat(
      this.staff(member) || record.criador === member.id || participants.includes(member.id),
      'Somente o organizador, os participantes confirmados ou a equipe podem criar a mesa desta atividade.',
    );
    return {
      chave: `${record.tipo}:${record.id}${match}`,
      tipo: record.tipo,
      codigo: record.id,
      confronto: options.confronto ?? '',
      participantes: [...new Set([...participants, record.criador, member.id])],
      nome: record.jogo ?? record.titulo ?? 'Partida',
    };
  }
  overwrites(category, me, member, origin) {
    const rows = new Map(
      [...category.permissionOverwrites.cache.values()].map((row) => [
        row.id,
        { id: row.id, type: row.type, allow: row.allow.bitfield, deny: row.deny.bitfield },
      ]),
    );
    const allow = (id, values, deny = []) => {
      const row = rows.get(id) ?? {
          id,
          type: member.guild.roles.cache.has(id) ? 0 : 1,
          allow: 0n,
          deny: 0n,
        },
        yes = new PermissionsBitField(values).bitfield,
        no = new PermissionsBitField(deny).bitfield;
      row.allow = (row.allow | yes) & ~no;
      row.deny = (row.deny | no) & ~yes;
      rows.set(id, row);
    };
    if (origin) allow(member.guild.id, [P.ViewChannel], [P.Connect]);
    allow(me.id, [P.ViewChannel, P.Connect, P.ManageChannels, P.MoveMembers]);
    for (const role of member.guild.roles.cache.values())
      if (
        role.id !== member.guild.id &&
        !role.permissions.has(P.Administrator) &&
        role.permissions.any([P.ManageGuild, P.ManageChannels, P.ModerateMembers])
      )
        allow(role.id, [P.ViewChannel, P.Connect]);
    for (const id of origin?.participantes ?? [member.id]) allow(id, [P.ViewChannel, P.Connect]);
    requireThat(
      rows.size <= 100,
      'Há permissões demais nesta categoria. Peça à equipe para simplificar os acessos.',
    );
    return [...rows.values()];
  }
  async create(member, options = {}) {
    return this.lock('criar', async () => {
      this.assertEnabled();
      requireThat(
        member.guild.id === this.config.guildId &&
          !member.user.bot &&
          !member.pending &&
          !member.isCommunicationDisabled?.(),
        'Conclua a triagem e aguarde terminar o tempo de espera antes de criar uma mesa.',
      );
      requireThat(
        member.voice.channelId &&
          (!options.automatic || member.voice.channelId === this.settings.entradaId),
        'Entre em um canal de voz para criar sua mesa.',
      );
      const { category, entry, me } = await this.validateChannels(member.guild, this.settings),
        origin = this.origin(member, options);
      requireThat(
        member.voice.channel?.type === ChannelType.GuildVoice &&
          member.voice.channel.permissionsFor(me)?.has([P.ViewChannel, P.MoveMembers]),
        'Entre em uma sala de voz comum onde o Taverneiro tenha Ver canal e Mover membros.',
      );
      requireThat(
        entry.permissionsFor(member)?.has([P.ViewChannel, P.Connect]) &&
          category.permissionsFor(member)?.has(P.ViewChannel),
        'Você precisa ter acesso à entrada e à categoria das mesas.',
      );
      const existing = Object.values(this.rooms).find((row) =>
        origin ? row.origem?.chave === origin.chave : row.donoId === member.id && !row.origem,
      );
      if (existing) {
        const channel = await this.channel(existing.id);
        if (channel && this.safeRoom(channel, existing)) {
          if (existing.preparando) {
            await this.applyAccess(channel, this.overwrites(category, me, member, origin));
            existing.preparando = false;
            this.save();
          }
          this.cancel(existing.id);
          try {
            await this.creationStep('liberar seu acesso à mesa existente', () =>
              channel.permissionOverwrites.edit(
                member.id,
                { ViewChannel: true, Connect: true },
                { type: 1 },
              ),
            );
            await this.creationStep('mover você para a mesa existente', () =>
              member.voice.setChannel(channel, 'Retorno à mesa temporária existente'),
            );
            this.lastCreationFailure = null;
          } finally {
            await this.touch(existing.id);
          }
          return existing;
        }
        this.forget(existing.id);
      }
      requireThat(
        Object.keys(this.rooms).length < this.settings.limiteSalas,
        'O limite de mesas temporárias foi atingido. Aguarde uma sala ficar vazia.',
      );
      requireThat(
        this.staff(member) ||
          Object.values(this.rooms).filter((row) => row.donoId === member.id).length <
            this.settings.limitePorMembro,
        'Você já atingiu seu limite de mesas. Use /mesa ver ou entre em uma mesa existente.',
      );
      requireThat(
        this.staff(member) || this.clock() - (this.lastCreate.get(member.id) ?? -Infinity) >= 10000,
        'Aguarde dez segundos antes de criar outra mesa.',
      );
      const name = this.name(
          options.nome ?? origin?.nome ?? `Mesa de ${member.displayName ?? member.user.username}`,
        ),
        limit = options.vagas ?? this.settings.vagasPadrao;
      requireThat(
        Number.isInteger(limit) && limit >= 0 && limit <= 99,
        'Escolha de 0 a 99 vagas; zero significa sem limite.',
      );
      this.assertEnabled();
      const desired = this.overwrites(category, me, member, origin);
      // O Discord herda as regras da categoria. Reenviar regras protegidas na criação pode gerar 50013.
      const channel = await this.creationStep(
        'criar a sala na categoria ' + text(category.name),
        () =>
          member.guild.channels.create({
            name,
            type: ChannelType.GuildVoice,
            parent: category.id,
            userLimit: limit,
            reason: 'Mesa temporária criada pelo Taverneiro para uma partida',
          }),
      );
      const row = {
        id: channel.id,
        guildId: member.guild.id,
        categoriaId: category.id,
        donoId: member.id,
        nome: name,
        vagas: limit,
        trancada: !!origin,
        preparando: true,
        criado: this.clock(),
        vaziaDesde: null,
        aguardandoEntradaAte: this.clock() + 15000,
        origem: origin
          ? {
              chave: origin.chave,
              tipo: origin.tipo,
              codigo: origin.codigo,
              confronto: origin.confronto,
            }
          : null,
      };
      this.rooms[row.id] = row;
      try {
        this.save();
      } catch (error) {
        delete this.rooms[row.id];
        if (this.occupancy(channel) === 0)
          await channel.delete('Reversão de criação sem persistência no banco').catch(() => {});
        throw error;
      }
      this.lastCreate.set(member.id, this.clock());
      if (this.lastCreate.size > 1000)
        for (const [id, time] of this.lastCreate)
          if (this.clock() - time > 60000) this.lastCreate.delete(id);
      if (origin) {
        const record = this.activities.store.data.registros[origin.codigo];
        if (origin.tipo === 'campeonato')
          (record.mesasTemporarias ??= {})[origin.confronto] = row.id;
        else record.mesaTemporariaId = row.id;
        record.sujo = true;
        this.activities.save();
      }
      try {
        await this.applyAccess(channel, desired);
        row.preparando = false;
        this.save();
        await this.creationStep('mover você da entrada para a mesa criada', () =>
          member.voice.setChannel(channel, 'Entrada na mesa temporária criada para o membro'),
        );
        this.lastCreationFailure = null;
      } finally {
        await this.touch(row.id);
      }
      if (channel.permissionsFor(me)?.has([P.SendMessages, P.EmbedLinks])) {
        try {
          const message = await channel.send(this.card(row));
          row.mensagem = message.id;
          this.save();
        } catch {
          this.log(
            new Error('Mesas: use /mesa ver na central para abrir os controles desta sala.'),
          );
        }
      }
      return row;
    });
  }
  name(value) {
    const name = String(value)
      .replace(/[@#<>\r\n]/g, '')
      .trim()
      .slice(0, 70);
    requireThat(name.length > 0, 'Informe um nome para a mesa.');
    return '🎮・' + name;
  }
  unlinkOrigin(row) {
    const record = row.origem && this.activities?.store.data.registros[row.origem.codigo];
    if (record?.mesaTemporariaId === row.id) {
      delete record.mesaTemporariaId;
      record.sujo = true;
      this.activities.save();
    }
    if (record?.mesasTemporarias?.[row.origem.confronto] === row.id) {
      delete record.mesasTemporarias[row.origem.confronto];
      record.sujo = true;
      this.activities.save();
    }
  }
  card(row) {
    return {
      embeds: [
        embed(
          '🍻 Mesa temporária da Taverna',
          `**Sala de voz:** <#${row.id}>\n**Responsável:** <@${row.donoId}>\n**Limite de pessoas:** ${row.vagas || 'Sem limite'}\n**Entrada:** ${row.trancada ? 'Bloqueada para novas conexões' : 'Liberada'}\n\n**Encerramento automático**\nA sala é removida após **${this.settings.apagarAposSegundos} segundo(s)** completamente vazia, incluindo a saída de bots. Uma nova entrada cancela a contagem.\n\n**Gerenciar sua mesa**\nUse os botões abaixo ou os comandos \`/mesa nome\`, \`/mesa vagas\`, \`/mesa permitir\`, \`/mesa transferir\` e \`/mesa retirar\` na central. Trancar bloqueia novas entradas e mantém a sala visível. A moderação mantém o acesso.`,
        ),
      ],
      components: [
        new ActionRowBuilder().addComponents(
          ...[
            ['trancar', '🔒 Trancar'],
            ['liberar', '🔓 Liberar'],
            ['ver', '🍻 Atualizar'],
          ].map(([action, label]) =>
            new ButtonBuilder()
              .setCustomId(`mesa:${action}:${row.id}`)
              .setLabel(label)
              .setStyle(ButtonStyle.Secondary),
          ),
        ),
      ],
      allowedMentions: { parse: [] },
    };
  }
  acceptsButton(i) {
    const [prefix, action, id, extra] = String(i.customId).split(':');
    const row = this.rooms[id];
    return (
      prefix === 'mesa' &&
      extra === undefined &&
      ['trancar', 'liberar', 'ver'].includes(action) &&
      i.guildId === this.config.guildId &&
      i.message?.author?.id === this.client.user.id &&
      row?.mensagem === i.message.id &&
      row.id === i.channelId
    );
  }
  async controlled(member, requested, write = true) {
    this.assertEnabled();
    const owned = Object.values(this.rooms).filter((row) => row.donoId === member.id);
    const id =
        requested ??
        (this.rooms[member.voice.channelId]
          ? member.voice.channelId
          : owned.length === 1
            ? owned[0].id
            : null),
      row = this.rooms[id];
    requireThat(
      row?.guildId === member.guild.id,
      'Escolha uma mesa temporária criada por este bot. Se tiver mais de uma, informe o canal.',
    );
    requireThat(
      !write || row.donoId === member.id || this.staff(member),
      'Somente o responsável por esta mesa ou a equipe pode usar esse controle.',
    );
    const channel = await this.channel(row.id);
    requireThat(
      channel && this.safeRoom(channel, row),
      'A mesa foi removida ou movida pela equipe. Ela não será alterada automaticamente.',
    );
    requireThat(
      channel.permissionsFor(member)?.has(P.ViewChannel),
      'Você precisa ter acesso à mesa.',
    );
    return { row, channel };
  }
  async control(i, action, options = {}) {
    const member = await this.member(i);
    const owned = Object.values(this.rooms).filter((row) => row.donoId === member.id);
    const id =
      options.canal ??
      (this.rooms[member.voice.channelId]
        ? member.voice.channelId
        : owned.length === 1
          ? owned[0].id
          : null);
    return this.lock('sala:' + id, async () => {
      const { row, channel } = await this.controlled(member, id, action !== 'ver');
      if (action === 'ver') return this.card(row);
      if (action === 'nome') {
        row.nome = this.name(options.nome);
        await channel.setName(row.nome, 'Nome escolhido pelo responsável pela mesa');
      } else if (action === 'vagas') {
        requireThat(
          Number.isInteger(options.vagas) && options.vagas >= 0 && options.vagas <= 99,
          'Escolha de 0 a 99 vagas.',
        );
        await channel.setUserLimit(options.vagas, 'Vagas escolhidas pelo responsável pela mesa');
        row.vagas = options.vagas;
      } else if (['trancar', 'liberar'].includes(action)) {
        if (action === 'trancar')
          for (const guest of channel.members.values())
            if (!guest.user.bot)
              await channel.permissionOverwrites.edit(guest.id, {
                ViewChannel: true,
                Connect: true,
              });
        await channel.permissionOverwrites.edit(i.guildId, { Connect: action === 'liberar' });
        row.trancada = action === 'trancar';
      } else {
        const target = await i.guild.members.fetch(options.membro);
        requireThat(
          !target.user.bot && !target.pending && !target.isCommunicationDisabled?.(),
          'Escolha um membro elegível da comunidade.',
        );
        if (action === 'permitir')
          await channel.permissionOverwrites.edit(target.id, { ViewChannel: true, Connect: true });
        else {
          requireThat(target.voice.channelId === row.id, 'Esse membro precisa estar nesta mesa.');
          if (action === 'transferir') {
            requireThat(
              this.staff(target) ||
                Object.values(this.rooms).filter(
                  (room) => room.donoId === target.id && room.id !== row.id,
                ).length < this.settings.limitePorMembro,
              'Esse membro já atingiu o limite de mesas sob sua responsabilidade.',
            );
            await channel.permissionOverwrites.edit(target.id, {
              ViewChannel: true,
              Connect: true,
            });
            row.donoId = target.id;
          } else {
            requireThat(
              action === 'retirar' &&
                target.id !== row.donoId &&
                target.id !== member.id &&
                !this.staff(target),
              'Não é permitido retirar o responsável, você mesmo ou integrantes da equipe por este controle.',
            );
            await target.voice.setChannel(null, 'Retirado da mesa temporária pelo responsável');
          }
        }
      }
      this.save();
      return this.card(row);
    });
  }
  async handleButton(i) {
    requireThat(
      i.guildId === this.config.guildId && i.message?.author?.id === this.client.user.id,
      'Esse controle não pertence ao Taverneiro.',
    );
    const [prefix, action, id, extra] = i.customId.split(':');
    requireThat(
      prefix === 'mesa' &&
        extra === undefined &&
        ['trancar', 'liberar', 'ver'].includes(action) &&
        (i.channelId === this.config.canais.comandos || this.acceptsButton(i)),
      'Abra os controles na central com /mesa ver.',
    );
    return this.control(i, action, { canal: id });
  }
}

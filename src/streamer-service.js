/**
 * Cadastros, aprovações, cargos e acompanhamento das transmissões.
 * Prefira configurar pelo painel; não retire a revalidação de quem aprova nem a origem dos botões.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cardTextVersion } from './card-text.js';
import { randomUUID, createHash } from 'node:crypto';
import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { assertRoleSafe, UserError, requirePermission } from './utils.js';
import { isCommandEnabled } from './command-visibility.js';
import {
  newStreamerData,
  migrateStreamers,
  parseStreamerChannel,
  commonStreamerRole,
  STREAM_PLATFORMS,
} from './streamer-settings.js';
import { streamerCard } from './streamer-cards.js';
import {
  syncStreamerApprovals,
  parseApprovalButton,
  privateApprovalChannel,
} from './streamer-approvals.js';
import { administrator } from './panel-auth.js';
import { StreamApiError } from './streamer-providers.js';
const need = (value, message) => {
  if (!value) throw new UserError(message);
};
export async function reviewStreamer(
  store,
  providers,
  input,
  actor,
  now = Date.now(),
  { beforeCommit = () => {}, canCommit = () => true } = {},
) {
  need(
    typeof input.id === 'string' && Object.hasOwn(store.data.contas, input.id),
    'Cadastro não encontrado. Recarregue a lista.',
  );
  const account = store.data.contas[input.id];
  need(account, 'Cadastro não encontrado. Recarregue a lista.');
  need(
    ['aprovar', 'recusar', 'revogar'].includes(input.acao),
    'Escolha aprovar, recusar ou revogar.',
  );
  const previous = JSON.stringify([
    account.status,
    account.membroId,
    account.plataforma,
    account.identificador,
    account.url,
  ]);
  let resolved;
  if (input.acao === 'aprovar') {
    need(
      ['pendente', 'recusado', 'revogado'].includes(account.status),
      'Esse cadastro já foi analisado ou retirado.',
    );
    need(
      !Object.values(store.data.contas).some(
        (a) =>
          a.id !== account.id &&
          a.membroId === account.membroId &&
          a.plataforma === account.plataforma &&
          a.status === 'aprovado',
      ),
      'Este membro já tem um canal aprovado nessa plataforma. Revogue o anterior antes de trocar.',
    );
    resolved = await providers.resolve(account);
  }
  await beforeCommit();
  need(
    canCommit(),
    'A função ou a configuração mudou enquanto o pedido era analisado. Nenhuma decisão foi aplicada.',
  );
  need(
    store.data.contas[input.id] === account &&
      JSON.stringify([
        account.status,
        account.membroId,
        account.plataforma,
        account.identificador,
        account.url,
      ]) === previous,
    'Este pedido foi alterado ou retirado durante a análise. Confira a lista atual antes de decidir.',
  );
  if (input.acao === 'aprovar') {
    need(
      !Object.values(store.data.contas).some(
        (a) =>
          a.id !== account.id &&
          a.membroId === account.membroId &&
          a.plataforma === account.plataforma &&
          a.status === 'aprovado',
      ),
      'Este membro já tem um canal aprovado nessa plataforma. Revogue o anterior antes de trocar.',
    );
    need(
      !Object.values(store.data.contas).some(
        (a) =>
          a.id !== account.id &&
          a.plataforma === account.plataforma &&
          a.externoId === resolved.externoId &&
          a.status === 'aprovado',
      ),
      'Esse canal já está aprovado para outro cadastro.',
    );
    Object.assign(account, resolved, { status: 'aprovado', estado: null, verificado: 0 });
  } else {
    account.status = input.acao === 'recusar' ? 'recusado' : 'revogado';
    account.estado = null;
  }
  account.revisadoPor = actor;
  account.revisadoEm = now;
  store.save();
}
export class StreamerService {
  constructor(
    client,
    configStore,
    store,
    providers,
    log = console.error,
    { clock = Date.now, approvalApi } = {},
  ) {
    Object.assign(this, { client, configStore, store, providers, log, clock });
    this.stopped = true;
    this.job = null;
    this.memberJobs = new Map();
    migrateStreamers(configStore.data);
    for (const [k, v] of Object.entries(newStreamerData())) store.data[k] ??= structuredClone(v);
    this.approvalApi =
      approvalApi ??
      ((path, method = 'GET', body) =>
        client.rest[method.toLowerCase()](path, body ? { body } : {}));
  }
  get cfg() {
    return this.configStore.data.streamers;
  }
  get data() {
    return this.store.data;
  }
  enabled() {
    return !this.stopped && this.cfg.ativo && isCommandEnabled(this.configStore.data, 'streamer');
  }
  approved(user) {
    return Object.values(this.data.contas).filter(
      (a) => a.status === 'aprovado' && (!user || a.membroId === user),
    );
  }
  save() {
    this.store.save();
  }
  acceptsReviewButton(i) {
    const board = this.data.aprovacoes;
    const component = (i.message?.components ?? []).some((row) =>
      (row.components ?? row.data?.components ?? []).some(
        (button) => (button.customId ?? button.custom_id ?? button.data?.custom_id) === i.customId,
      ),
    );
    return (
      !!parseApprovalButton(i.customId) &&
      i.guildId === this.configStore.data.guildId &&
      i.channelId === this.cfg.canalAprovacoesId &&
      board?.canal === i.channelId &&
      board.mensagem === i.message?.id &&
      i.message?.author?.id === this.client.user.id &&
      component
    );
  }
  handleReviewButton(i) {
    const task = (this.reviewJob ?? Promise.resolve())
      .catch(() => {})
      .then(() => this.doReviewButton(i));
    this.reviewJob = task;
    task.then(
      () => {
        if (this.reviewJob === task) this.reviewJob = null;
      },
      () => {
        if (this.reviewJob === task) this.reviewJob = null;
      },
    );
    return task;
  }
  async doReviewButton(i) {
    need(this.enabled(), 'A função Streamers está pausada pelo painel.');
    need(
      this.acceptsReviewButton(i),
      'Este botão não pertence ao aviso atual de solicitações. Use a mensagem atual no canal de aprovações.',
    );
    const decision = parseApprovalButton(i.customId),
      guildId = this.configStore.data.guildId;
    const authorize = async () => {
      const [guild, member, channel] = await Promise.all([
        this.approvalApi(`/guilds/${guildId}`),
        this.approvalApi(`/guilds/${guildId}/members/${i.user.id}`),
        this.approvalApi(`/channels/${i.channelId}`),
      ]);
      need(
        guild.id === guildId && !member.user?.bot && administrator(guild, member, i.user.id),
        'Somente administradores ou o dono do servidor podem aprovar ou rejeitar streamers. Gerenciar servidor sozinho não permite esta ação.',
      );
      need(
        privateApprovalChannel(channel, guildId, this.client.user.id),
        'O canal de solicitações perdeu a configuração privada. Use Criar ou ajustar canal privado no painel.',
      );
      need(
        this.enabled() && this.acceptsReviewButton(i),
        'A função ou o aviso mudou. Confira a mensagem atual antes de decidir.',
      );
    };
    await authorize();
    const account = Object.hasOwn(this.data.contas, decision.id)
      ? this.data.contas[decision.id]
      : null;
    need(
      account?.status === 'pendente',
      'Este pedido já foi analisado ou retirado. Nenhuma nova decisão foi aplicada.',
    );
    try {
      await reviewStreamer(this.store, this.providers, decision, i.user.id, this.clock(), {
        beforeCommit: authorize,
        canCommit: () =>
          this.enabled() && this.acceptsReviewButton(i) && account.status === 'pendente',
      });
    } catch (error) {
      if (error instanceof StreamApiError)
        throw new UserError(
          `Não consegui validar o canal: ${error.code}. O pedido continua pendente. Confira a conexão da plataforma no painel e tente novamente mais tarde.`,
        );
      throw error;
    }
    let notice = '';
    try {
      await this.refreshApprovals();
    } catch (error) {
      this.failure('aprovacoes', error);
      notice += ' O aviso será atualizado no próximo ciclo.';
    }
    try {
      await this.refreshMember(account.membroId);
    } catch (error) {
      this.failure('discord', error);
      notice += ' Os cargos e o card serão conferidos no próximo ciclo.';
    }
    return {
      content: `✅ Solicitação de **${STREAM_PLATFORMS[account.plataforma]}** de <@${account.membroId}> **${decision.acao === 'aprovar' ? 'aprovada' : 'rejeitada'}**. Decisão salva.${notice}`,
      allowedMentions: { parse: [] },
    };
  }
  failure(platform, error) {
    this.data.falhas.push({
      plataforma: platform,
      codigo: String(error?.code ?? 'operacao').slice(0, 40),
      data: this.clock(),
    });
    this.data.falhas = this.data.falhas.slice(-20);
    this.save();
  }
  async register(i, platform, input) {
    need(this.enabled(), 'A função Streamers está pausada pelo painel.');
    const member = await i.guild.members.fetch(i.user.id);
    need(this.enabled(), 'A função Streamers foi pausada.');
    need(
      !member.user.bot && !member.pending,
      'Conclua a triagem do servidor antes de cadastrar um canal.',
    );
    const parsed = parseStreamerChannel(platform, input),
      previous = Object.values(this.data.contas).find(
        (a) =>
          a.membroId === i.user.id &&
          a.plataforma === platform &&
          ['pendente', 'aprovado'].includes(a.status),
      );
    need(
      !previous,
      'Você já tem um canal pendente ou aprovado nessa plataforma. Retire o cadastro antes de trocar.',
    );
    need(
      Object.values(this.data.contas).filter((a) => ['pendente', 'aprovado'].includes(a.status))
        .length < 150,
      'O limite de cadastros ativos foi atingido. Procure a equipe.',
    );
    need(
      !Object.values(this.data.contas).some(
        (a) =>
          a.plataforma === platform &&
          a.identificador === parsed.identificador &&
          ['pendente', 'aprovado'].includes(a.status),
      ),
      'Esse endereço já tem um cadastro pendente ou aprovado.',
    );
    // Limite também os históricos para impedir crescimento por solicitações repetidas.
    const own = Object.values(this.data.contas).filter((a) => a.membroId === i.user.id);
    for (const old of own
      .filter((a) => !['pendente', 'aprovado'].includes(a.status))
      .sort((a, b) => b.criado - a.criado)
      .slice(6))
      delete this.data.contas[old.id];
    const id = randomUUID();
    this.data.contas[id] = {
      id,
      membroId: i.user.id,
      nomeMembro: member.displayName,
      username: member.user.username,
      ...parsed,
      status: 'pendente',
      criado: this.clock(),
    };
    this.save();
    await this.refreshApprovals().catch((error) => this.failure('aprovacoes', error));
    return '✅ Canal cadastrado para análise. Um administrador precisa aprová-lo pelo aviso privado de solicitações ou pelo painel antes da divulgação e da concessão do cargo permanente.';
  }
  async withdraw(i, platform) {
    const rows = Object.values(this.data.contas).filter(
      (a) =>
        a.membroId === i.user.id &&
        a.plataforma === platform &&
        ['pendente', 'aprovado'].includes(a.status),
    );
    need(rows.length, 'Você não tem cadastro ativo nessa plataforma.');
    for (const a of rows) {
      a.status = 'removido';
      a.retiradoEm = this.clock();
      a.estado = null;
    }
    this.save();
    await this.refreshApprovals().catch((error) => this.failure('aprovacoes', error));
    await this.refreshMember(i.user.id);
    return '✅ Cadastro retirado. Seus outros canais aprovados continuam válidos.';
  }
  async notificationRole(i, receive) {
    const role = await i.guild.roles.fetch(this.cfg.cargoAvisosId),
      me = i.guild.members.me ?? (await i.guild.members.fetchMe());
    need(
      this.cfg.cargoAvisosId,
      'Prepare os cargos com /streamer preparar ou escolha o cargo de avisos pelo painel.',
    );
    assertRoleSafe(role, i.guild, me);
    const member = await i.guild.members.fetch(i.user.id);
    need(!member.pending, 'Conclua a triagem do servidor.');
    if (receive) await member.roles.add(role, 'Avisos de lives: escolha do próprio membro');
    else await member.roles.remove(role, 'Avisos de lives: escolha do próprio membro');
    return receive
      ? '🔔 Cargo de avisos adicionado. Cards fixos editados não reenviam notificações.'
      : '✅ Cargo de avisos removido.';
  }
  async prepare(i) {
    requirePermission(i, P.ManageGuild);
    const guild = i.guild;
    const step = async (label, action, hint) => {
      try {
        return await action();
      } catch (error) {
        if ([50013, 50001].includes(error.code))
          throw new UserError(`O Discord recusou ${label}. ${hint}`);
        throw error;
      }
    };
    const me = await guild.members.fetchMe();
    const required = [
      [P.ManageChannels, 'Gerenciar canais'],
      [P.ManageRoles, 'Gerenciar cargos'],
      [P.ViewChannel, 'Ver canais'],
      [P.SendMessages, 'Enviar mensagens'],
      [P.EmbedLinks, 'Inserir links'],
      [P.ReadMessageHistory, 'Ler histórico'],
    ];
    const missing = required
      .filter(([permission]) => !me.permissions.has(permission))
      .map(([, name]) => name);
    need(
      !missing.length,
      `No cargo do Taverneiro, ative: ${missing.join(', ')}. Não é necessário Administrador.`,
    );
    const [allChannels, roles] = await Promise.all([guild.channels.fetch(), guild.roles.fetch()]);
    for (const [key, name, color] of [
      ['cargoPermanenteId', '🎥 Criadores da Taverna', 0x9b59b6],
      ['cargoAoVivoId', '📡 Transmitindo da Taverna', 0xed4245],
      ['cargoAvisosId', '🔔 Avisos de lives', 0x3498db],
    ]) {
      let role = this.cfg[key] ? roles.get(this.cfg[key]) : null;
      role ??= roles.find(
        (r) =>
          r.name === name &&
          commonStreamerRole(r, guild.id) &&
          r.position < me.roles.highest.position,
      );
      if (!role)
        role = await step(
          `a criação do cargo ${name}`,
          () =>
            guild.roles.create({
              name,
              color,
              permissions: [],
              hoist: key !== 'cargoAvisosId',
              mentionable: false,
              reason: 'Preparação autorizada do Palco dos Streamers',
            }),
          'Confira Gerenciar cargos no cargo do Taverneiro e a posição dele na lista de cargos.',
        );
      assertRoleSafe(role, guild, me);
      this.cfg[key] = role.id;
      this.configStore.save();
    }
    const ordered = await guild.roles.fetch(),
      permanent = ordered.get(this.cfg.cargoPermanenteId),
      onAir = ordered.get(this.cfg.cargoAoVivoId);
    if (onAir.position <= permanent.position) {
      const target = Math.min(permanent.position + 1, me.roles.highest.position - 1);
      if (target > onAir.position)
        await step(
          'a ordenação dos cargos de streamer',
          () => guild.roles.setPositions([{ role: onAir.id, position: target }]),
          'Coloque o cargo do Taverneiro acima dos cargos Criadores da Taverna e Transmitindo da Taverna.',
        );
    }
    let channel = this.cfg.canalId ? allChannels.get(this.cfg.canalId) : null;
    if (!channel)
      channel = allChannels.find(
        (ch) =>
          ch?.type === ChannelType.GuildText &&
          ch.name === '🔴・ao-vivo-na-taverna' &&
          ch.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel),
      );
    // Na criação, só enviamos permissões presentes no cargo do bot.
    // A proibição de tópicos é aplicada depois, com Gerenciar permissões explícito no destino.
    const botAllow = [
      P.ViewChannel,
      P.SendMessages,
      P.EmbedLinks,
      P.ReadMessageHistory,
      P.ManageRoles,
    ];
    if (me.permissions.has(P.AttachFiles)) botAllow.push(P.AttachFiles);
    if (!channel)
      channel = await step(
        'a criação do canal de lives',
        () =>
          guild.channels.create({
            name: '🔴・ao-vivo-na-taverna',
            type: ChannelType.GuildText,
            permissionOverwrites: [
              {
                id: guild.id,
                allow: [P.ViewChannel, P.ReadMessageHistory],
                deny: [P.SendMessages],
              },
              { id: me.id, allow: botAllow },
            ],
            reason: 'Canal público de lives solicitado pela equipe',
          }),
        'Confira Gerenciar canais e Gerenciar cargos no cargo do Taverneiro.',
      );
    need(
      channel.type === 0 && channel.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel),
      'Escolha um canal de texto público para as lives.',
    );
    this.cfg.canalId = channel.id;
    this.configStore.save();
    const channelHint = `Em <#${channel.id}> → Editar canal → Permissões, permita ao Taverneiro Ver canal e Gerenciar permissões. Confira também as regras da categoria. Depois repita /streamer preparar.`;
    const botAccess = {
      ViewChannel: true,
      SendMessages: true,
      EmbedLinks: true,
      ReadMessageHistory: true,
      ManageRoles: true,
    };
    // Mencionar cargos é opcional e não pode ser concedido se estiver ausente no servidor.
    if (me.permissions.has(P.MentionEveryone)) botAccess.MentionEveryone = true;
    await step(
      'o ajuste do acesso do Taverneiro no canal de lives',
      () => channel.permissionOverwrites.edit(me.id, botAccess),
      channelHint,
    );
    await step(
      'o bloqueio de mensagens e tópicos dos membros no canal de lives',
      () =>
        channel.permissionOverwrites.edit(
          guild.id,
          {
            SendMessages: false,
            CreatePublicThreads: false,
            CreatePrivateThreads: false,
            SendMessagesInThreads: false,
          },
          { reason: 'Canal de anúncios de lives: leitura para membros' },
        ),
      channelHint,
    );
    for (const role of roles.values())
      if (
        role.id !== guild.id &&
        !role.managed &&
        !role.permissions.has(P.Administrator) &&
        role.permissions.any([P.ManageGuild, P.ManageMessages, P.ModerateMembers])
      )
        await step(
          'a liberação de publicação para a equipe no canal de lives',
          () =>
            channel.permissionOverwrites.edit(role.id, {
              SendMessages: true,
              ReadMessageHistory: true,
            }),
          channelHint,
        );
    return `✅ Palco preparado em <#${channel.id}>. Configure as conexões e aprove os cadastros no menu Streamers do painel.`;
  }
  async syncRoles(member, approved, live) {
    const guild = member.guild,
      me = guild.members.me ?? (await guild.members.fetchMe()),
      saved = (this.data.cargos[member.id] ??= { permanente: [], aoVivo: [] });
    for (const [kind, key, wanted] of [
      ['permanente', 'cargoPermanenteId', approved],
      ['aoVivo', 'cargoAoVivoId', live],
    ]) {
      const desired = wanted ? this.cfg[key] : '';
      for (const id of [...saved[kind]])
        if (id !== desired) {
          const role = await guild.roles.fetch(id);
          if (role) {
            assertRoleSafe(role, guild, me);
            if (member.roles.cache.has(id))
              await member.roles.remove(role, 'Estado dos canais aprovados do streamer');
          }
          saved[kind] = saved[kind].filter((v) => v !== id);
          this.save();
        }
      if (desired && (!saved[kind].includes(desired) || !member.roles.cache.has(desired))) {
        const role = await guild.roles.fetch(desired);
        assertRoleSafe(role, guild, me);
        if (!this.enabled()) return;
        await member.roles.add(role, 'Canal aprovado / transmissão confirmada pelo Taverneiro');
        if (!saved[kind].includes(desired)) saved[kind].push(desired);
        this.save();
      }
    }
  }
  refreshMember(id) {
    const previous = this.memberJobs.get(id) ?? Promise.resolve();
    const task = previous.catch(() => {}).then(() => this.doRefreshMember(id));
    this.memberJobs.set(id, task);
    task.then(
      () => {
        if (this.memberJobs.get(id) === task) this.memberJobs.delete(id);
      },
      () => {
        if (this.memberJobs.get(id) === task) this.memberJobs.delete(id);
      },
    );
    return task;
  }
  async doRefreshMember(id) {
    if (!this.enabled()) return;
    const guild = this.client.guilds.cache.get(this.configStore.data.guildId);
    if (!guild) return;
    const present = await guild.members.fetch(id).catch((error) => {
      if (error.code !== 10007) throw error;
      return null;
    });
    if (present && (present.user.bot || present.pending)) return;
    const member = present ?? {
      id,
      guild,
      user: { username: 'Criador da Taverna' },
      displayName:
        Object.values(this.data.contas).find((a) => a.membroId === id)?.nomeMembro ??
        'Criador da Taverna',
    };
    const accounts = this.approved(id),
      paused = !present || !!this.data.membros[id]?.pausado,
      now = this.clock();
    const fresh = accounts.map((a) => ({
      ...a,
      estado: {
        ...a.estado,
        live:
          !!a.estado?.live && now - (a.verificado ?? 0) <= this.cfg.expirarEstadoMinutos * 60000,
      },
    }));
    const live = !paused && fresh.some((a) => a.estado.live);
    if (present) {
      try {
        await this.syncRoles(member, accounts.length > 0, live);
      } catch (e) {
        this.failure('cargos', e);
      }
    }
    const saved = this.data.cards[id];
    if (!this.cfg.canalId || (!saved && !live)) return;
    const channelId = this.cfg.canalId,
      channel = await this.client.channels.fetch(channelId);
    need(
      channel?.guildId === guild.id &&
        channel.type === 0 &&
        channel.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel),
      'Confira o canal público das lives pelo painel.',
    );
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          'streamer-1',
          cardTextVersion(),
          member.displayName,
          member.displayAvatarURL?.(),
          paused,
          fresh.map((a) => [a.id, a.estado, a.status]),
          accounts.length,
        ]),
      )
      .digest('hex');
    let card = saved;
    if (!card || card.canal !== channelId) {
      card = this.data.cards[id] = {
        canal: channelId,
        mensagem: null,
        geracao: (saved?.geracao ?? 0) + 1,
      };
      this.save();
    }
    let message = null;
    if (card.mensagem) {
      try {
        message = await channel.messages.fetch(card.mensagem);
      } catch (e) {
        if (e.code !== 10008) throw e;
        card.mensagem = null;
        card.geracao++;
        this.save();
      }
      if (message)
        need(
          message.author?.id === this.client.user.id,
          'O card salvo não pertence ao Taverneiro.',
        );
    }
    if (message && card.hash === hash) return;
    if (!message && card.pendente) {
      let before;
      for (let page = 0; page < 2 && !message; page++) {
        const recent = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) });
        message = recent.find(
          (m) =>
            m.author?.id === this.client.user.id &&
            m.embeds?.some(
              (e) => (e.author ?? e.data?.author)?.url === 'https://discord.com/users/' + id,
            ),
        );
        if (recent.size < 100) break;
        before = recent.last()?.id;
      }
    }
    if (!this.enabled()) return;
    const payload = streamerCard(member, fresh, {
      paused,
      stale: accounts.some((a) => a.estado?.live && !fresh.find((f) => f.id === a.id)?.estado.live),
    });
    if (message) await message.edit(payload);
    else {
      // Só a primeira criação menciona o cargo; edições de cards fixos não geram uma nova notificação.
      if (this.cfg.mencionarPrimeiroCard && this.cfg.cargoAvisosId && live) {
        payload.content = `<@&${this.cfg.cargoAvisosId}>`;
        payload.allowedMentions = { parse: [], roles: [this.cfg.cargoAvisosId] };
      }
      const nonce = String(
        BigInt(
          '0x' +
            createHash('sha256')
              .update(`streamer:${guild.id}:${id}:${channelId}:${card.geracao}`)
              .digest('hex')
              .slice(0, 15),
        ),
      );
      card.pendente = true;
      this.save();
      message = await channel.send({ ...payload, nonce, enforceNonce: true });
    }
    Object.assign(card, { mensagem: message.id, hash, aoVivo: live, pendente: false });
    this.save();
  }
  refreshApprovals() {
    const task = (this.approvalJob ?? Promise.resolve())
      .catch(() => {})
      .then(() =>
        syncStreamerApprovals({
          api: this.approvalApi,
          config: this.configStore.data,
          store: this.store,
          botId: this.client.user.id,
          enabled: () => this.enabled(),
        }),
      );
    this.approvalJob = task;
    task.then(
      () => {
        if (this.approvalJob === task) this.approvalJob = null;
      },
      () => {
        if (this.approvalJob === task) this.approvalJob = null;
      },
    );
    return task;
  }
  async run() {
    if (!this.enabled()) return;
    const accounts = this.approved(),
      now = this.clock();
    await this.refreshApprovals().catch((error) => this.failure('aprovacoes', error));
    for (const platform of ['twitch', 'kick']) {
      const rows = accounts.filter((a) => a.plataforma === platform);
      if (!rows.length || !this.providers.ready(platform)) continue;
      try {
        const statuses = await this.providers.pollMany(platform, rows);
        if (!this.enabled()) return;
        for (const a of rows)
          if (statuses.has(a.id)) {
            a.estado = statuses.get(a.id);
            a.verificado = now;
          }
        this.save();
      } catch (e) {
        this.failure(platform, e);
      }
    }
    const yt = accounts
      .filter((a) => a.plataforma === 'youtube')
      .sort((a, b) => (a.ultimaBusca ?? 0) - (b.ultimaBusca ?? 0));
    const day = new Date(now).toLocaleDateString('en-CA', { timeZone: 'America/Los_Angeles' });
    if (this.data.youtube.dia !== day) {
      this.data.youtube = { dia: day, usadas: 0, proxima: this.data.youtube.proxima ?? 0 };
      this.save();
    }
    for (const a of yt) {
      if (!this.enabled()) return;
      if (!this.providers.ready('youtube')) break;
      const budget = this.data.youtube,
        discover =
          !a.estado?.live &&
          now - (a.ultimaBusca ?? 0) >= this.cfg.youtubeIntervaloMinutos * 60000 &&
          now >= (budget.proxima ?? 0) &&
          budget.usadas < this.cfg.youtubePesquisasDiarias;
      if (!a.estado?.live && !discover) continue;
      if (discover) {
        a.ultimaBusca = now;
        budget.usadas++;
        budget.proxima = now + Math.ceil(86400000 / this.cfg.youtubePesquisasDiarias);
        this.save();
      }
      try {
        const state = await this.providers.youtubeState(a, discover);
        if (!this.enabled()) return;
        if (state) {
          a.estado = state;
          a.verificado = now;
          this.save();
        }
      } catch (e) {
        this.failure('youtube', e);
        break;
      }
    }
    for (const id of new Set([
      ...Object.values(this.data.contas).map((a) => a.membroId),
      ...Object.keys(this.data.cargos),
    ])) {
      if (!this.enabled()) return;
      try {
        await this.refreshMember(id);
      } catch (e) {
        this.failure('discord', e);
      }
    }
  }
  tick() {
    if (!this.enabled() || this.job) return this.job ?? Promise.resolve();
    this.job = this.run()
      .catch((e) => this.failure('geral', e))
      .finally(() => (this.job = null));
    return this.job;
  }
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    this.tick();
    this.timer = setInterval(() => this.tick(), this.cfg.intervaloSegundos * 1000);
    this.timer.unref();
  }
  async cleanupLive() {
    const guild = this.client.guilds.cache.get(this.configStore.data.guildId);
    if (!guild) return;
    for (const [id, saved] of Object.entries(this.data.cargos))
      if (saved.aoVivo?.length) {
        try {
          const member = await guild.members.fetch(id).catch((e) => {
            if (e.code !== 10007) throw e;
            return null;
          });
          const me = guild.members.me ?? (await guild.members.fetchMe());
          for (const roleId of saved.aoVivo) {
            const role = await guild.roles.fetch(roleId);
            if (role && member) {
              assertRoleSafe(role, guild, me);
              if (member.roles.cache.has(roleId))
                await member.roles.remove(
                  role,
                  'Taverneiro parado: estado ao vivo sem monitoramento',
                );
            }
          }
          saved.aoVivo = [];
          this.save();
        } catch (e) {
          this.failure('discord', e);
        }
      }
  }
  async stop() {
    this.stopped = true;
    clearInterval(this.timer);
    if (this.job) await this.job;
    await Promise.allSettled([...this.memberJobs.values(), this.approvalJob, this.reviewJob]);
    await this.cleanupLive();
  }
}

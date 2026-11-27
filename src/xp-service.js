import { messageText } from './message-templates.js';
import { xpGoalSummary } from './xp-goals.js';
/**
 * Eventos, cargos e atualização dos quadros de XP.
 * Configure pontos e canais pelo painel; preserve filtros e limites para evitar ganho indevido.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import {
  Events,
  PermissionFlagsBits as P,
  ChannelType,
  AttachmentBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { createHash } from 'node:crypto';
import { XpEngine, XP_ROLES, xpOptions, levelFor } from './xp.js';
import { renderLevel, renderRanking, XP_RANKING_CARD_VERSION } from './xp-images.js';
import { discordAction } from './command-errors.js';
import { assertRoleSafe, UserError } from './utils.js';
import { cardTextVersion } from './card-text.js';
import { isCommandEnabled } from './command-visibility.js';

const identity = (member) => ({
  id: member.id,
  nome: member.displayName ?? member.user.username,
  avatar:
    member.displayAvatarURL?.({ extension: 'png', size: 128 }) ??
    member.user.displayAvatarURL?.({ extension: 'png', size: 128 }) ??
    '',
});
export function eligibleVoice(guild) {
  const result = new Map();
  for (const channel of guild.channels.cache.values()) {
    if (
      channel.type !== ChannelType.GuildVoice ||
      channel.id === guild.afkChannelId ||
      /ausentes|afk/i.test(channel.name?.normalize('NFKD') ?? '') ||
      !channel.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel)
    )
      continue;
    const members = [...channel.members.values()].filter(
      (m) =>
        !m.user.bot &&
        !m.pending &&
        !m.voice.selfDeaf &&
        !m.voice.serverDeaf &&
        !m.isCommunicationDisabled?.(),
    );
    if (members.length < 2) continue;
    for (const member of members) result.set(member.id, { ...identity(member), canal: channel.id });
  }
  return result;
}
export function eligibleMessage(message, config, now = Date.now()) {
  if (
    message.guildId !== config.guildId ||
    message.author?.bot ||
    message.webhookId ||
    message.system ||
    ![0, 19].includes(message.type) ||
    !message.member ||
    message.member.pending ||
    message.member.isCommunicationDisabled?.()
  )
    return false;
  if (message.createdTimestamp < now - 120000 || message.createdTimestamp > now + 10000)
    return false;
  const channel = message.channel;
  if (channel.type === ChannelType.PrivateThread) return false;
  const id = channel.isThread?.() ? channel.parentId : channel.id;
  // Só os salões autorizados contam. Comandos, auditoria e canais privados ficam de fora.
  if ([config.canais.comandos, config.canais.auditoria].includes(channel.id)) return false;
  return (
    xpOptions(config).canaisTexto.includes(id) &&
    !!channel.permissionsFor(message.guild.roles.everyone)?.has(P.ViewChannel)
  );
}
export function createXpService(
  client,
  configStore,
  store,
  log = console.error,
  { clock = Date.now, images = { renderLevel, renderRanking } } = {},
) {
  const config = () => configStore.data,
    engine = new XpEngine(store, config, clock);
  const pending = new Set(),
    roleJobs = new Map();
  let running = false,
    timer,
    lastPanel = 0,
    panelJob,
    prepareJob,
    preparingRoles = false;
  function track(promise) {
    const task = Promise.resolve(promise)
      .catch((error) => log(new Error(`XP: ${error?.message ?? 'operação indisponível'}`)))
      .finally(() => pending.delete(task));
    pending.add(task);
    return task;
  }
  async function syncRole(member) {
    if (!isCommandEnabled(config(), 'xp')) return;
    if (preparingRoles || member.pending || member.user.bot || member.guild.id !== config().guildId)
      return;
    const rewards = xpOptions(config()).cargos,
      record = store.data.membros[member.id];
    if (!record || record.ativo === false || !rewards.length) return;
    const me = member.guild.members.me ?? (await member.guild.members.fetchMe());
    if (!me.permissions.has(P.ManageRoles)) return;
    const target = rewards
      .filter((r) => r.nivel <= levelFor(record.total))
      .sort((a, b) => b.nivel - a.nivel)[0];
    // Revalida todos os cargos antes de conceder qualquer um: um cargo alterado pela equipe não vira prêmio.
    const roles = new Map();
    for (const reward of rewards) {
      const role = await member.guild.roles.fetch(reward.cargoId);
      assertRoleSafe(role, member.guild, me);
      roles.set(role.id, role);
    }
    if (target && !member.roles.cache.has(target.cargoId))
      await member.roles.add(
        roles.get(target.cargoId),
        'Reconhecimento por nível de XP da Taverna',
      );
    for (const [id, role] of roles)
      if (id !== target?.cargoId && member.roles.cache.has(id))
        await member.roles.remove(role, 'Atualização do título de XP; o nível continua salvo');
  }
  function enqueueRole(member) {
    const previous = roleJobs.get(member.id) ?? Promise.resolve();
    const next = track(previous.then(() => syncRole(member)));
    roleJobs.set(member.id, next);
    next.finally(() => {
      if (roleJobs.get(member.id) === next) roleJobs.delete(member.id);
    });
    return next;
  }
  async function restoreRoles(guild) {
    if (!isCommandEnabled(config(), 'xp')) return;
    if (!xpOptions(config()).cargos.length) return;
    const ids = Object.keys(store.data.membros);
    // Recupera também pessoas fora do cache depois de reiniciar. Não carrega a lista inteira do servidor.
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(4, ids.length) }, async () => {
        while (cursor < ids.length) {
          const id = ids[cursor++];
          let member;
          try {
            member = guild.members.cache.get(id) ?? (await guild.members.fetch(id));
          } catch (error) {
            if (error.code === 10007) engine.membership(id, false);
            else
              log(
                new Error(
                  'XP: não consegui conferir um membro salvo; o título será tentado novamente na próxima participação.',
                ),
              );
            continue;
          }
          if (!member || member.user.bot) continue;
          engine.membership(id, true);
          await enqueueRole(member);
        }
      }),
    );
  }
  function sampleVoice() {
    if (!isCommandEnabled(config(), 'xp')) {
      engine.resetVoice();
      return;
    }
    const guild = client.guilds.cache.get(config().guildId);
    if (!guild) {
      engine.resetVoice();
      return;
    }
    for (const award of engine.voiceTick(eligibleVoice(guild), clock())) {
      const member = guild.members.cache.get(award.id);
      if (member) enqueueRole(member);
    }
  }
  client.on(Events.MessageCreate, (message) => {
    if (!running || !isCommandEnabled(config(), 'xp')) return;
    try {
      if (
        eligibleMessage(message, config(), clock()) &&
        engine.award(
          {
            ...identity(message.member),
            mensagemId: message.id,
            mensagemEm: message.createdTimestamp,
          },
          'mensagem',
          clock(),
        )
      )
        enqueueRole(message.member);
    } catch (error) {
      log(error);
    }
  });
  client.on(Events.VoiceStateUpdate, (_before, after) => {
    if (!running || !isCommandEnabled(config(), 'xp') || after.guild.id !== config().guildId)
      return;
    try {
      sampleVoice();
    } catch (error) {
      log(error);
    }
  });
  client.on(Events.GuildMemberRemove, (member) => {
    if (isCommandEnabled(config(), 'xp') && member.guild.id === config().guildId) {
      try {
        engine.membership(member.id, false);
      } catch (error) {
        log(error);
      }
    }
  });
  client.on(Events.GuildMemberAdd, (member) => {
    if (!isCommandEnabled(config(), 'xp') || member.guild.id !== config().guildId) return;
    try {
      engine.membership(member.id, true);
      if (!member.pending) enqueueRole(member);
    } catch (error) {
      log(error);
    }
  });
  client.on(Events.GuildMemberUpdate, (before, after) => {
    if (
      isCommandEnabled(config(), 'xp') &&
      after.guild.id === config().guildId &&
      before.pending &&
      !after.pending
    )
      enqueueRole(after);
  });
  client.on(Events.ShardDisconnect, () => engine.resetVoice());
  client.on(Events.ShardReconnecting, () => engine.resetVoice());
  client.on(Events.ShardResume, () => engine.resetVoice());

  async function level(member, { metaNivel, solicitante } = {}) {
    if (member.guild.id !== config().guildId || member.user.bot)
      throw new UserError('Escolha uma pessoa da Taverna para consultar o nível.');
    const showGoals = config().melhorias?.xp.metas !== false;
    if (metaNivel != null) {
      if (!showGoals) throw new UserError('As metas de XP estão desativadas no painel.');
      if (solicitante !== member.id) throw new UserError('Você só pode definir a própria meta.');
      if (!Number.isInteger(metaNivel) || metaNivel < 0 || metaNivel > 1000)
        throw new UserError('Escolha uma meta entre 1 e 1000, ou 0 para remover.');
      if (metaNivel && metaNivel <= levelFor(store.data.membros[member.id]?.total ?? 0))
        throw new UserError('Escolha uma meta acima do seu nível atual.');
      const goals = (store.data.metas ??= {});
      if (metaNivel) goals[member.id] = metaNivel;
      else delete goals[member.id];
      store.save();
    }
    const rows = engine.ranking(),
      record = store.data.membros[member.id] ?? { total: 0, mensal: 0 };
    const reward = XP_ROLES.filter((r) => r.nivel <= levelFor(record.total)).at(-1);
    const meta = showGoals ? xpGoalSummary(record.total, store.data.metas?.[member.id] ?? 0) : null;
    const buffer = await images.renderLevel({
      meta,
      member: { ...record, ...identity(member) },
      mensal: record.mensal,
      posicao: rows.findIndex((r) => r.id === member.id) + 1 || null,
      cargo: reward?.nome ?? 'Primeiro título no nível 1',
    });
    return {
      content: `✨ Progresso de ${member.displayName ?? member.user.username}${xpOptions(config()).ativo ? '' : ' • ganho de XP pausado'}${meta ? '\n\n' + meta.lines.join('\n') : ''}`,
      files: [new AttachmentBuilder(buffer, { name: 'nivel-taverna.png' })],
      allowedMentions: { parse: [] },
    };
  }
  async function ranking(tipo = 'geral', pagina = 1) {
    const rows = engine.ranking(tipo),
      paginas = Math.max(1, Math.ceil(rows.length / 10));
    if (pagina > paginas) throw new UserError(`Este ranking tem ${paginas} página(s).`);
    const buffer = await images.renderRanking({
      rows: rows.slice((pagina - 1) * 10, pagina * 10),
      tipo,
      mes: store.data.mes,
      pagina,
      paginas,
      total: rows.length,
      now: clock(),
    });
    return {
      content: `🏆 Ranking de XP ${tipo === 'mensal' ? 'do mês' : 'geral'} • página ${pagina} de ${paginas}`,
      files: [new AttachmentBuilder(buffer, { name: `ranking-${tipo}.png` })],
      allowedMentions: { parse: [] },
    };
  }
  async function doPublish(force) {
    if (!isCommandEnabled(config(), 'ranking')) return { desativado: true };
    const channelId = config().canais.ranking;
    if (!channelId) return { semCanal: true };
    const geral = engine.ranking(),
      mensal = engine.ranking('mensal');
    const hash = createHash('sha256')
      .update(
        JSON.stringify([
          XP_RANKING_CARD_VERSION,
          cardTextVersion(),
          geral.slice(0, 10),
          mensal.slice(0, 10),
          geral.length,
          mensal.length,
          store.data.mes,
          xpOptions(config()).ativo,
          config().canais.comandos,
        ]),
      )
      .digest('hex');
    const channel = await client.channels.fetch(channelId);
    if (channel?.guildId !== config().guildId || channel.type !== ChannelType.GuildText)
      throw new UserError('Configure um canal de texto do servidor para o ranking.');
    const saved = store.data.painel;
    let message = null;
    if (saved?.canal === channelId)
      message = await channel.messages.fetch(saved.mensagem).catch((error) => {
        if (error.code !== 10008) throw error;
        return null;
      });
    if (message && message.author.id !== client.user.id)
      throw new UserError('O painel salvo não pertence ao Taverneiro.');
    if (!force && message && saved.hash === hash) return { url: message.url, atualizado: false };
    const [generalImage, monthlyImage] = await Promise.all([
      images.renderRanking({
        rows: geral.slice(0, 10),
        total: geral.length,
        paginas: Math.max(1, Math.ceil(geral.length / 10)),
        tipo: 'geral',
        now: clock(),
      }),
      images.renderRanking({
        rows: mensal.slice(0, 10),
        total: mensal.length,
        paginas: Math.max(1, Math.ceil(mensal.length / 10)),
        tipo: 'mensal',
        mes: store.data.mes,
        now: clock(),
      }),
    ]);
    const commands = config().canais.comandos;
    const payload = {
      content: messageText(
        'ranking_xp_texto',
        `🏆 **Quadro de Honra da Taverna**\n**Ranking geral:** XP acumulado ao longo da participação.\n**Ranking mensal:** XP obtido no mês, considerando o horário de Brasília.\n${xpOptions(config()).ativo ? `${xpOptions(config()).mensagemXP} XP por mensagem válida (intervalo de ${xpOptions(config()).intervaloMensagemSegundos} s) e ${xpOptions(config()).vozXP} XP por ${xpOptions(config()).intervaloVozMinutos} min de voz com companhia. Limite diário: ${xpOptions(config()).limiteDiarioMensagem} XP de texto + ${xpOptions(config()).limiteDiarioVoz} XP de voz.` : 'O ganho de XP está pausado; o progresso continua salvo.'}\nUse **/nivel** e **/ranking** ${commands ? `em <#${commands}>` : 'no canal de comandos'} para consultar seu progresso e as outras páginas.`,
      ),
      attachments: [],
      files: [
        new AttachmentBuilder(generalImage, { name: 'ranking-geral.png' }),
        new AttachmentBuilder(monthlyImage, { name: 'ranking-mensal.png' }),
      ],
      components: commands
        ? [
            new ActionRowBuilder().addComponents(
              new ButtonBuilder()
                .setLabel('Consultar meu nível e ranking')
                .setStyle(ButtonStyle.Link)
                .setURL(`https://discord.com/channels/${config().guildId}/${commands}`),
            ),
          ]
        : [],
      allowedMentions: { parse: [] },
    };
    if (!isCommandEnabled(config(), 'ranking')) return { desativado: true };
    if (message) await message.edit(payload);
    else message = await channel.send(payload);
    store.data.painel = { canal: channelId, mensagem: message.id, hash };
    store.save();
    if (!message.pinned) {
      try {
        await message.pin('Quadro automático de XP da Taverna');
      } catch {
        log(
          new Error(
            'XP: painel publicado, mas não foi possível fixá-lo. A equipe pode fixar a mensagem manualmente.',
          ),
        );
      }
    }
    return { url: message.url, atualizado: true };
  }
  function publish(force = false) {
    if (panelJob) return panelJob;
    panelJob = doPublish(force).finally(() => {
      panelJob = null;
    });
    return panelJob;
  }
  async function configure({ ativo, channel, textChannel, removeText, member }) {
    if (removeText && !textChannel)
      throw new UserError('Escolha a opção sala para remover um canal da lista de XP.');
    if (channel) {
      const me = member.guild.members.me ?? (await member.guild.members.fetchMe());
      if (
        channel.guildId !== config().guildId ||
        channel.type !== ChannelType.GuildText ||
        !channel.permissionsFor(member)?.has(P.ViewChannel)
      )
        throw new UserError(
          'Escolha um canal de texto deste servidor que você consiga visualizar.',
        );
      if (!channel.permissionsFor(member.guild.roles.everyone)?.has(P.ViewChannel))
        throw new UserError('O quadro de honra precisa ficar em um canal público da comunidade.');
      if (
        !channel
          .permissionsFor(me)
          ?.has([P.ViewChannel, P.SendMessages, P.AttachFiles, P.ReadMessageHistory])
      )
        throw new UserError(
          'No canal de ranking, permita ao Taverneiro: Ver canal, Enviar mensagens, Anexar arquivos e Ver histórico.',
        );
    }
    if (
      textChannel &&
      (textChannel.guildId !== config().guildId ||
        ![ChannelType.GuildText, ChannelType.GuildForum].includes(textChannel.type) ||
        !textChannel.permissionsFor(member)?.has(P.ViewChannel) ||
        !textChannel.permissionsFor(member.guild.roles.everyone)?.has(P.ViewChannel) ||
        [config().canais.comandos, config().canais.auditoria].includes(textChannel.id))
    )
      throw new UserError(
        'Escolha um salão público de texto ou fórum; comandos e auditoria não geram XP.',
      );
    config().xp = xpOptions(config());
    if (ativo != null) {
      config().xp.ativo = ativo;
      engine.resetVoice();
    }
    if (channel) config().canais.ranking = channel.id;
    if (textChannel) {
      const ids = new Set(config().xp.canaisTexto);
      if (removeText) ids.delete(textChannel.id);
      else ids.add(textChannel.id);
      config().xp.canaisTexto = [...ids];
    }
    configStore.save();
    return channel ? publish(true) : null;
  }
  async function doPrepareRoles(guild) {
    if (!isCommandEnabled(config(), 'xp'))
      throw new UserError('O sistema de XP está desativado no painel do Taverneiro.');
    if (guild.id !== config().guildId)
      throw new UserError('Os títulos de XP pertencem somente à Taverna configurada.');
    const me = guild.members.me ?? (await guild.members.fetchMe());
    if (!me.permissions.has(P.ManageRoles))
      throw new UserError(
        'O Taverneiro precisa de Gerenciar cargos, abaixo da equipe e acima dos títulos de XP.',
      );
    config().xp = xpOptions(config());
    await guild.roles.fetch();
    const prepared = [],
      previous = config().xp.cargos;
    const legacyTitles = {
      1: 'Aprendiz da Taverna',
      5: 'Frequentador da Taverna',
      10: 'Aventureiro Experiente',
      20: 'Veterano do Caos',
      30: 'Lenda da Taverna',
    };
    const progress = (config().xp.preparoCargos ??= {});
    for (const spec of XP_ROLES) {
      // Migra pelo título, nunca pelo número antigo: Lenda (antes nível 30) passa ao 120.
      const existing = previous.find(
        (r) =>
          r.nome === spec.nome ||
          (!r.nome && config().xp.titulosIntervalo !== 15 && legacyTitles[r.nivel] === spec.nome),
      );
      const id = existing?.cargoId ?? progress[spec.nome];
      let role = id
        ? await guild.roles.fetch(id).catch((error) => {
            if (error.code !== 10011) throw error;
            return null;
          })
        : null;
      role ??= guild.roles.cache.find((r) => r.name === spec.nome && !r.managed);
      if (!role)
        role = await discordAction(
          {
            action: 'criar um título de XP',
            roleName: spec.nome,
            permissions: ['Gerenciar cargos'],
            hint: 'O cargo do Taverneiro precisa ficar acima dos títulos de XP.',
          },
          () =>
            guild.roles.create({
              name: spec.nome,
              colors: { primaryColor: spec.cor },
              permissions: [],
              hoist: true,
              mentionable: false,
              reason: 'Títulos de participação do sistema de XP',
            }),
        );
      assertRoleSafe(role, guild, me);
      prepared.push({ nivel: spec.nivel, nome: spec.nome, cargoId: role.id });
      progress[spec.nome] = role.id;
      configStore.save(); // Salva o preparo parcial para retomar sem duplicar cargos.
    }
    config().xp.cargos = prepared;
    config().xp.titulosIntervalo = 15;
    delete config().xp.preparoCargos;
    configStore.save();
    preparingRoles = false;
    await restoreRoles(guild);
    return XP_ROLES.map((r) => `Nível ${r.nivel}: **${r.nome}**`).join('\n');
  }
  function prepareRoles(guild) {
    if (guild.id !== config().guildId)
      return Promise.reject(
        new UserError('Os títulos de XP pertencem somente à Taverna configurada.'),
      );
    if (prepareJob) return prepareJob;
    preparingRoles = true;
    prepareJob = doPrepareRoles(guild).finally(() => {
      prepareJob = null;
      preparingRoles = false;
    });
    return prepareJob;
  }
  function start() {
    if (running) return;
    running = true;
    try {
      if (isCommandEnabled(config(), 'xp') && engine.rollover(clock())) store.save();
      sampleVoice();
    } catch (error) {
      log(error);
    }
    const guild = client.guilds.cache.get(config().guildId),
      options = xpOptions(config());
    if (guild && isCommandEnabled(config(), 'xp'))
      track(options.cargosAutomaticos ? prepareRoles(guild) : restoreRoles(guild));
    if (config().canais.ranking) track(publish());
    lastPanel = clock();
    timer = setInterval(() => {
      if (!client.isReady()) {
        engine.resetVoice();
        return;
      }
      try {
        sampleVoice();
        if (clock() - lastPanel >= xpOptions(config()).atualizarPainelMinutos * 60000) {
          lastPanel = clock();
          track(publish());
        }
      } catch (error) {
        log(error);
      }
    }, 30000);
    timer.unref();
  }
  async function flush() {
    while (pending.size) await Promise.allSettled([...pending]);
  }
  async function stop() {
    running = false;
    clearInterval(timer);
    engine.resetVoice();
    await Promise.allSettled([
      flush(),
      ...(panelJob ? [panelJob] : []),
      ...(prepareJob ? [prepareJob] : []),
    ]);
    await flush();
  }
  return {
    start,
    stop,
    level,
    ranking,
    configure,
    prepareRoles,
    publish,
    engine,
    flush,
    syncMemberRole: enqueueRole,
  };
}

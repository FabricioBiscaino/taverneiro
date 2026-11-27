import { decorateEmbed } from './message-templates.js';
/**
 * Recepção, despedidas, proteção e publicação de auditoria.
 * Textos podem ser ajustados; ativação e canais devem ser configurados no painel.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import {
  Events,
  PermissionFlagsBits as P,
  AuditLogEvent,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
} from 'discord.js';
import { assertRoleSafe, embed, text, cut } from './utils.js';
import { auditCard, nativeAuditEmbed, auditText, userInfo, when } from './audit-format.js';
import { auditAllowed, nativeAuditContext, auditTextKind } from './audit-policy.js';
import { isCommandEnabled } from './command-visibility.js';
import { AuditMessageCache } from './audit-message-cache.js';
import { messageEvidence, privateAuditDestination } from './audit-message-cards.js';
import { createHash } from 'node:crypto';

export function welcomeEmbed(member, config) {
  return memberCard(
    member,
    '🍻 Boas-vindas à Taverna do Norte',
    `Olá, <@${member.id}>! Que bom ter você na comunidade.\n\n**Para começar**\n1. Leia <#${config.canais.regras}> e conclua a triagem do Discord.\n2. Apresente-se em <#${config.canais.apresentacoes}> e conte quais jogos você costuma jogar.\n3. Conheça os canais e encontre companhia para suas próximas partidas.\n\n**Cuide da sua privacidade**\nNão publique documentos, data de nascimento completa, senhas ou códigos de acesso.`,
  ).addFields(
    {
      name: '📅 Chegada à Taverna',
      value: when(member.joinedTimestamp ?? Date.now()),
      inline: true,
    },
    memberCountField(member.guild),
  );
}

function memberCountField(guild) {
  return {
    name: '🍻 Contas na comunidade',
    value: Number.isInteger(guild?.memberCount)
      ? `${guild.memberCount} membros (incluindo bots)`
      : 'Contagem indisponível',
    inline: true,
  };
}
function memberCard(member, title, description) {
  const user = member.user;
  const avatar =
    member.displayAvatarURL?.({ size: 256 }) ?? user?.displayAvatarURL?.({ size: 256 });
  const card = embed(title, description, false).addFields(
    {
      name: '🎮 Nome de usuário',
      value: user?.username ? `@${auditText(user.username)}` : 'Não disponível',
      inline: true,
    },
    {
      name: '🪪 Nome na Taverna',
      value: auditText(member.displayName ?? user?.globalName ?? user?.username ?? 'Aventureiro'),
      inline: true,
    },
  );
  if (avatar)
    card.setThumbnail(avatar).setAuthor({
      name: cut(member.displayName ?? user?.username ?? 'Aventureiro', 256),
      iconURL: avatar,
    });
  return decorateEmbed(card, title.startsWith('🍻') ? 'boas_vindas' : 'despedidas', {
    usuario: `<@${member.id}>`,
    username: user?.username ?? 'Aventureiro',
  });
}
export function farewellEmbed(member) {
  const name = auditText(
    member.displayName ?? member.user?.globalName ?? member.user?.username ?? 'Um aventureiro',
  );
  const card = memberCard(
    member,
    '🚪 Saída da comunidade',
    `**${name}** saiu da **Taverna do Norte**.\n\n🍻 Obrigado pelas aventuras compartilhadas. Que sua próxima jornada traga boas partidas!`,
  ).setColor(0x9b6b57);
  if (member.joinedTimestamp)
    card.addFields({
      name: '📅 Estava conosco desde',
      value: when(member.joinedTimestamp),
      inline: true,
    });
  return card.addFields(
    { name: '🕒 Saída da Taverna', value: when(Date.now()), inline: true },
    memberCountField(member.guild),
  );
}

export function memberAuditEmbed(member, leaving = false) {
  const card = auditCard(
    leaving ? 'Membro deixou a comunidade' : 'Novo membro na comunidade',
    leaving
      ? 'Esta conta deixou o servidor. Este evento sozinho não informa se houve saída voluntária, expulsão ou banimento; ações da equipe aparecem em registros próprios.'
      : 'Esta conta acabou de entrar no servidor. A triagem das regras e as permissões do Discord continuam sendo aplicadas.',
    [
      { name: '👤 Membro', value: userInfo(member), inline: true },
      {
        name: 'Tipo de conta',
        value: member.user?.bot ? 'Aplicativo / bot' : 'Pessoa',
        inline: true,
      },
      {
        name: '📅 Conta do Discord criada em',
        value: when(member.user?.createdTimestamp),
        inline: true,
      },
      {
        name: leaving ? '📅 Entrou na Taverna em' : '📜 Triagem das regras',
        value: leaving
          ? when(member.joinedTimestamp)
          : member.pending
            ? 'Ainda pendente'
            : 'Sem triagem pendente',
        inline: true,
      },
      memberCountField(member.guild),
    ],
  );
  const avatar =
    member.displayAvatarURL?.({ size: 128 }) ?? member.user?.displayAvatarURL?.({ size: 128 });
  if (avatar) card.setThumbnail(avatar);
  return card;
}

export function panel(config) {
  const link = (id, label, emoji) =>
    new ButtonBuilder()
      .setLabel(label)
      .setEmoji(emoji)
      .setStyle(ButtonStyle.Link)
      .setURL(`https://discord.com/channels/${config.guildId}/${id}`);
  return {
    embeds: [
      embed(
        '🐉 Balcão da Taverna',
        `Encontre os principais recursos do Taverneiro nos atalhos abaixo.\n\n**Promoções e jogos gratuitos**\nConsulte ofertas da Steam e da Epic Games, conforme as lojas ativadas pela equipe.\n\n**Música na Taverna**\nEntre na Mesa do Bardo e use \`/musica tocar\` para adicionar uma música.\n\n**Comunidade**\nLeia as regras e apresente-se para encontrar jogadores com os mesmos interesses.\n\n${config.canais.comandos ? `**Central de comandos:** <#${config.canais.comandos}>\n` : ''}Use \`/ajuda\` para consultar as funções. Os botões de participação também funcionam nos cartões registrados da comunidade.`,
        'balcao',
      ),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        config.canais.comandos
          ? link(config.canais.comandos, 'Comandos do bot', '🤖')
          : new ButtonBuilder()
              .setCustomId('taverna:promocoes')
              .setLabel('Ver promoções')
              .setEmoji('🏷️')
              .setStyle(ButtonStyle.Primary),
        link(config.canais.comandos || config.canais.musica, 'Pedir música', '🎶'),
        link(config.canais.apresentacoes, 'Apresente-se', '🪪'),
        link(config.canais.regras, 'Regras', '📜'),
      ),
    ],
    allowedMentions: { parse: [] },
  };
}

export function communityService(client, configStore, music, log = console.error, options = {}) {
  let auditQueue = Promise.resolve();
  let queued = 0;
  const pendingEvents = new Set();
  const spamBuckets = new Map();
  const config = () => configStore.data;
  const channelHistory = new Map();
  const remember = (channel) => {
    if (!channel?.id || channel.guildId !== config().guildId) return;
    channelHistory.delete(channel.id);
    channelHistory.set(channel.id, {
      id: channel.id,
      type: channel.type,
      parentId: channel.parentId,
      guildId: channel.guildId,
    });
    if (channelHistory.size > 1000) channelHistory.delete(channelHistory.keys().next().value);
  };
  for (const event of [Events.ChannelCreate, Events.ChannelUpdate, Events.ChannelDelete])
    client.on(event, (...args) => remember(args.at(-1)));
  const resolveChannel = async (id) =>
    client.channels.cache?.get(id) ??
    channelHistory.get(id) ??
    (await client.channels.fetch(id).catch(() => null));
  const allowed = (context) => auditAllowed(config(), context, resolveChannel);
  const messageCache = new AuditMessageCache(client, config, allowed, options);
  const deletionJobs = new Map();
  async function audit(title, description, fields = [], context = {}) {
    context = { ...context, kind: context.kind ?? auditTextKind(title) };
    if (
      !isCommandEnabled(config(), 'auditoria') ||
      !config().canais.auditoria ||
      !(await allowed(context))
    )
      return false;
    if (queued >= 100) {
      log(new Error('Fila de auditoria cheia; consulte também o registro nativo do Discord.'));
      return false;
    }
    queued++;
    const task = auditQueue.then(async () => {
      if (!isCommandEnabled(config(), 'auditoria') || !(await allowed(context))) return false;
      const channel = await client.channels.fetch(config().canais.auditoria);
      if (!channel?.isTextBased() || channel.guildId !== config().guildId)
        throw new Error('Canal de auditoria inválido.');
      if (context.evidence && !privateAuditDestination(channel, config()))
        throw new Error(
          'O conteúdo de mensagens exige um canal de auditoria privado. Negue Ver canal ao @everyone e revise os cargos com acesso.',
        );
      const card = typeof title === 'string' ? auditCard(title, description, fields) : title;
      let complete = true;
      let files = context.files ?? [];
      if (context.evidence && files.length) {
        const me = channel.guild.members.me ?? (await channel.guild.members.fetchMe());
        if (!channel.permissionsFor(me)?.has(P.AttachFiles)) {
          if (context.partialNotified) return false;
          card.setImage(null).addFields({
            name: '⚠️ Anexos aguardando entrega',
            value:
              'Permita Anexar arquivos ao Taverneiro neste canal. A cópia temporária será tentada novamente enquanto estiver dentro da retenção.',
          });
          files = [];
          complete = false;
        }
      }
      if (!isCommandEnabled(config(), 'auditoria') || !(await allowed(context))) return false;
      await channel.send({
        embeds: [card],
        ...(files.length ? { files } : {}),
        ...(context.deliveryKey
          ? {
              nonce: createHash('sha256')
                .update(
                  config().canais.auditoria +
                    ':' +
                    context.deliveryKey +
                    (complete ? '' : 'parcial'),
                )
                .digest('hex')
                .slice(0, 24),
              enforceNonce: true,
            }
          : {}),
        allowedMentions: { parse: [] },
      });
      if (!complete) context.notifyPartial?.();
      return complete;
    });
    auditQueue = task.catch(log).finally(() => {
      queued--;
    });
    return task;
  }
  const watch = (event, fn) =>
    client.on(event, (...args) => {
      const task = Promise.resolve()
        .then(() => fn(...args))
        .catch(log);
      pendingEvents.add(task);
      task.finally(() => pendingEvents.delete(task));
    });
  const independent = async (tasks) => {
    const results = await Promise.allSettled(tasks);
    for (const result of results) if (result.status === 'rejected') log(result.reason);
  };
  async function notifyMember(member, leaving = false) {
    const command = leaving ? 'despedidas' : 'boas_vindas';
    if (!isCommandEnabled(config(), command)) return false;
    const settings = leaving ? config().despedidas : config().boasVindas;
    const channelId = leaving ? config().canais.despedidas : config().canais.boasVindas;
    if (member.guild.id !== config().guildId || member.user?.bot || !settings?.ativo || !channelId)
      return false;
    const channel = await client.channels.fetch(channelId);
    if (!channel?.isTextBased() || channel.guildId !== config().guildId)
      throw new Error(`Canal de ${leaving ? 'despedidas' : 'boas-vindas'} inválido.`);
    if (!isCommandEnabled(config(), command)) return false;
    await channel.send({
      embeds: [leaving ? farewellEmbed(member) : welcomeEmbed(member, config())],
      allowedMentions: { parse: [] },
    });
    return true;
  }
  async function assignMemberRole(member) {
    if (!isCommandEnabled(config(), 'boas_vindas')) return;
    const roleId = config().boasVindas.cargoId;
    if (!roleId || member.pending || member.user.bot || member.guild.id !== config().guildId)
      return;
    const role = await member.guild.roles.fetch(roleId);
    const me = member.guild.members.me ?? (await member.guild.members.fetchMe());
    if (!me.permissions.has(P.ManageRoles))
      throw new Error('O bot não tem Gerenciar cargos para o cargo de entrada.');
    assertRoleSafe(role, member.guild, me);
    if (isCommandEnabled(config(), 'boas_vindas') && !member.roles.cache.has(role.id))
      await member.roles.add(role, 'Cargo comum de entrada após a triagem de regras');
  }
  watch(Events.GuildMemberAdd, async (member) => {
    if (member.guild.id !== config().guildId) return;
    await independent([
      audit(memberAuditEmbed(member)),
      notifyMember(member),
      assignMemberRole(member),
    ]);
  });
  watch(Events.GuildMemberUpdate, async (before, after) => {
    if (before.pending && !after.pending) await assignMemberRole(after);
  });
  watch(Events.GuildMemberRemove, (member) => {
    if (member.guild.id === config().guildId)
      return independent([audit(memberAuditEmbed(member, true)), notifyMember(member, true)]);
  });
  watch(Events.GuildAuditLogEntryCreate, async (entry, guild) => {
    if (guild.id !== config().guildId) return;
    if ([AuditLogEvent.MemberMove, AuditLogEvent.MemberDisconnect].includes(entry.action)) return;
    if (!isCommandEnabled(config(), 'auditoria') || !config().auditoria.ativo) return;
    const context = nativeAuditContext(entry);
    if (!(await allowed(context))) return;
    // Busca somente os nomes públicos ausentes no cache, sem adivinhar o responsável.
    if (!entry.executor?.username && entry.executorId)
      entry.executor = await client.users.fetch(entry.executorId).catch(() => null);
    if (
      ['User', 'Message'].includes(entry.targetType) &&
      !entry.target?.username &&
      entry.targetId &&
      entry.action !== AuditLogEvent.MessageBulkDelete
    )
      entry.target = await client.users.fetch(entry.targetId).catch(() => null);
    return audit(nativeAuditEmbed(entry, guild), undefined, [], context);
  });
  watch(Events.VoiceStateUpdate, (before, after) => {
    if (after.guild.id !== config().guildId) return;
    music.checkEmpty(after.guild);
    // A movimentação de voz alimenta somente música e XP; não gera auditoria.
  });
  function deletedMessage(message, bulk = false) {
    const key = message.channelId + ':' + message.id;
    const task = (deletionJobs.get(key) ?? Promise.resolve())
      .catch(() => {})
      .then(() => deletedMessageNow(message, bulk));
    deletionJobs.set(key, task);
    const clear = () => {
      if (deletionJobs.get(key) === task) deletionJobs.delete(key);
    };
    task.then(clear, clear);
    return task;
  }
  async function deletedMessageNow(message, bulk = false) {
    if (config().auditoria?.tipos?.exclusoes === false) {
      messageCache.remove(message.id);
      return;
    }
    if (
      message.guildId !== config().guildId ||
      message.channelId === config().canais.auditoria ||
      message.author?.bot
    )
      return;
    const snapshot = await messageCache.get(message);
    if (snapshot) {
      messageCache.markDeleted(snapshot, bulk);
      const pages = messageEvidence(snapshot, {
        files: messageCache.files(snapshot),
        bulk,
        contentEnabled: messageCache.contentIntent(),
      });
      let delivered = true;
      for (const [index, page] of pages.entries())
        delivered =
          (await audit(page.card, undefined, [], {
            kind: 'exclusoes',
            channelId: message.channelId,
            channel: message.channel,
            evidence: true,
            files: page.files,
            deliveryKey: `auditoria:${snapshot.guildId}:${snapshot.id}:${index}`,
            partialNotified: snapshot.partialNotice === true,
            notifyPartial: () => {
              snapshot.partialNotice = true;
              messageCache.write(snapshot);
            },
          })) && delivered;
      if (delivered) messageCache.remove(message.id);
      return;
    }
    return audit(
      'Mensagem excluída',
      'Uma mensagem foi excluída. A cópia do conteúdo não está disponível: confira se a auditoria de conteúdo está ativada, o canal está selecionado e o Taverneiro recebeu a mensagem antes da exclusão.',
      [
        { name: '📍 Canal', value: `<#${message.channelId}>`, inline: true },
        { name: '✍️ Autor da mensagem', value: userInfo(message.author), inline: true },
        {
          name: 'Quem apagou',
          value:
            'Não informado neste evento. Quando a equipe apaga uma mensagem, o Discord pode gerar um registro administrativo separado.',
        },
        { name: 'Referência', value: `ID da mensagem: \`${message.id}\`` },
      ],
      { channelId: message.channelId, channel: message.channel },
    );
  }
  watch(Events.MessageCreate, (message) => messageCache.capture(message));
  watch(Events.MessageDelete, (message) => deletedMessage(message));
  let retrying = false,
    stopping = false;
  async function retryAudit() {
    if (retrying || stopping) return;
    retrying = true;
    try {
      for (const snap of messageCache.pending()) {
        if (stopping) break;
        const channel = await resolveChannel(snap.channelId);
        await deletedMessage(
          { id: snap.id, guildId: snap.guildId, channelId: snap.channelId, channel, partial: true },
          snap.bulkDeletion,
        ).catch(log);
      }
    } finally {
      retrying = false;
    }
  }
  watch(Events.ClientReady, retryAudit);
  const retryTimer = setInterval(() => {
    const task = retryAudit().catch(log);
    pendingEvents.add(task);
    task.finally(() => pendingEvents.delete(task));
  }, 60000);
  retryTimer.unref();
  watch(Events.MessageBulkDelete, async (messages, channel) => {
    if (
      channel.guildId !== config().guildId ||
      !(await allowed({ channelId: channel.id, channel }))
    )
      return;
    await audit(
      'Exclusão de mensagens em lote',
      `${messages.size} mensagem(ns) excluída(s) em <#${channel.id}>. Os registros seguintes mostram cada mensagem e as cópias disponíveis. O responsável, quando informado pelo Discord, aparece no registro administrativo separado.`,
      [],
      { channelId: channel.id, channel },
    );
    for (const message of messages.values()) await deletedMessage(message, true);
  });
  watch(Events.MessageUpdate, async (before, after) => {
    if (config().auditoria?.tipos?.edicoes === false) {
      await messageCache.capture(after);
      return;
    }
    if (
      after.guildId !== config().guildId ||
      after.channelId === config().canais.auditoria ||
      after.author?.bot
    )
      return;
    const previous = await messageCache.get(before);
    const previousFiles = messageCache.files(previous);
    const current = await messageCache.capture(after);
    if (!after.editedTimestamp || before.editedTimestamp === after.editedTimestamp) {
      if (
        !current ||
        (previous?.content === current.content &&
          JSON.stringify(previous?.attachments.map((a) => a.id)) ===
            JSON.stringify(current.attachments.map((a) => a.id)))
      )
        return;
    }
    if (current) {
      const removed = previousFiles.filter(
        (file) => !current.attachments.some((a) => a.id === file.id),
      );
      for (const page of messageEvidence(current, {
        before: previous,
        files: removed,
        deleted: false,
        contentEnabled: messageCache.contentIntent(),
      }))
        await audit(page.card, undefined, [], {
          kind: 'edicoes',
          channelId: after.channelId,
          channel: after.channel,
          evidence: true,
          files: page.files,
        });
      return;
    }
    return audit(
      'Mensagem editada',
      'O autor alterou uma mensagem. O conteúdo anterior não é armazenado.',
      [
        { name: '✍️ Autor', value: userInfo(after.author), inline: true },
        { name: '📍 Canal', value: `<#${after.channelId}>`, inline: true },
        { name: 'Mensagem', value: `[Abrir mensagem](${after.url})\nID: \`${after.id}\`` },
        { name: '🕒 Horário da edição', value: when(after.editedTimestamp) },
      ],
      { channelId: after.channelId, channel: after.channel },
    );
  });
  watch(Events.GuildScheduledEventCreate, (event) => {
    if (event.guildId === config().guildId)
      return audit('Evento criado', `Nome: ${text(event.name)}\nID: ${event.id}`, [], {
        voice: [1, 2].includes(event.entityType),
        channelId: event.channelId,
      });
  });
  watch(Events.MessageCreate, async (message) => {
    const protection = config().protecao;
    if (
      !isCommandEnabled(config(), 'protecao') ||
      !protection?.ativo ||
      message.guildId !== config().guildId ||
      message.author.bot ||
      message.member?.permissions.has(P.ModerateMembers) ||
      message.author.id === message.guild.ownerId
    )
      return;
    const now = Date.now(),
      key = message.author.id;
    const bucket = spamBuckets.get(key) ?? { times: [], blockedUntil: 0 };
    bucket.times = bucket.times.filter((t) => now - t < protection.janelaSegundos * 1000);
    bucket.times.push(now);
    spamBuckets.set(key, bucket);
    if (spamBuckets.size > 1000)
      for (const [id, b] of spamBuckets) if (b.times.at(-1) < now - 60000) spamBuckets.delete(id);
    if (now < bucket.blockedUntil || bucket.times.length < protection.limite) return;
    bucket.blockedUntil = now + 60000;
    bucket.times = [];
    let action = 'Alerta registrado, sem punição automática.';
    if (protection.silenciar) {
      const member = message.member ?? (await message.guild.members.fetch(message.author.id));
      if (!isCommandEnabled(config(), 'protecao')) return;
      if (member.moderatable) {
        await member.timeout(60000, 'Excesso de mensagens detectado pelo Taverneiro');
        action = 'Tempo de espera de 1 minuto aplicado.';
      } else
        action =
          'Não foi possível aplicar o tempo de espera; confira as permissões e a hierarquia.';
    }
    await audit(
      'Excesso de mensagens',
      `Membro: ${text(message.author.tag)}\nCanal: <#${message.channelId}>\nLimite: ${protection.limite} mensagens em ${protection.janelaSegundos}s.\n${action}`,
      [],
      { channelId: message.channelId, channel: message.channel },
    );
  });
  return {
    get busy() {
      return (
        pendingEvents.size > 0 ||
        deletionJobs.size > 0 ||
        messageCache.jobs.size > 0 ||
        queued > 0 ||
        retrying
      );
    },
    audit,
    assignMemberRole,
    retryAudit,
    stop: async () => {
      stopping = true;
      clearInterval(retryTimer);
      await messageCache.stop();
      while (pendingEvents.size) await Promise.allSettled([...pendingEvents]);
      await auditQueue;
    },
    flush: async () => {
      while (pendingEvents.size) await Promise.allSettled([...pendingEvents]);
      await auditQueue;
    },
  };
}

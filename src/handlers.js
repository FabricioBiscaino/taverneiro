/**
 * Porta de entrada das interações, central de comandos e respostas privadas.
 * O intervalo técnico está em configuracao/operacao.js; não remova as verificações de acesso.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P, EmbedBuilder, MessageFlags } from 'discord.js';
import { text, UserError, assertRoleSafe } from './utils.js';
import { commandModules, activityCommandNames } from './command-registry.js';
import { postOffers } from './comando/promocoes.js';
import { isCommandVisible, isCommandEnabled } from './command-visibility.js';
import { describeCommandError, commandErrorReference, commandLabel } from './command-errors.js';
import { OPERATION_DEFAULTS } from './configuracao/operacao.js';
export { helpEmbed } from './comando/ajuda.js';

export function createHandlers(client, configStore, state, services, membersEnabled) {
  const { music, activities, mesas, streamers } = services;
  const cooldowns = new Map();
  const cfg = () => configStore.data;
  async function handle(i) {
    if (i.isAutocomplete?.()) {
      if (
        !i.inGuild() ||
        i.guildId !== cfg().guildId ||
        i.channelId !== cfg().canais?.comandos ||
        !isCommandEnabled(cfg(), 'mesa') ||
        i.commandName !== 'mesa' ||
        cfg().mesas?.ativo === false
      )
        return i.respond([]);
      const focused = i.options.getFocused(true);
      if (focused.name !== 'modelo') return i.respond([]);
      return i.respond(
        (cfg().melhorias?.mesas.modelos ?? [])
          .filter((t) =>
            (t.nome + ' ' + t.id)
              .toLocaleLowerCase('pt-BR')
              .includes(String(focused.value).toLocaleLowerCase('pt-BR')),
          )
          .slice(0, 25)
          .map((t) => ({
            name: (t.nome + ' • ' + (t.vagas || 'sem limite') + ' vagas').slice(0, 100),
            value: t.id,
          })),
      );
    }
    if (activities?.adventures?.recognizes(i)) return activities.adventures.handle(i);
    if (activities?.ticketForms?.recognizes(i)) return activities.ticketForms.handle(i);
    if (activities?.upgrades?.recognizes(i)) return activities.upgrades.handle(i);
    if (!i.isChatInputCommand() && !i.isButton()) return;
    if (!i.inGuild() || i.guildId !== cfg().guildId)
      return i.reply({
        content: 'Este Taverneiro atende apenas à Taverna do Norte configurada.',
        flags: MessageFlags.Ephemeral,
      });
    const commandsChannel = cfg().canais?.comandos;
    // Exceções à central só valem para cartões reconhecidos pelo serviço responsável.
    const activityButton = i.isButton() && activities?.acceptsButton(i);
    const mesaButton = i.isButton() && mesas?.acceptsButton(i);
    const streamerButton = i.isButton() && streamers?.acceptsReviewButton(i);
    const inactiveTicket =
      i.isButton() && !activityButton && activities?.inactiveTicketPanelMessage?.(i);
    if (inactiveTicket)
      return i.reply({
        content: inactiveTicket,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    const participation = activityButton || mesaButton || streamerButton;
    if (commandsChannel && i.channelId !== commandsChannel && !participation)
      return i.reply({
        content: `🤖 Use os comandos e botões do Taverneiro somente em <#${commandsChannel}>. Os botões de participação funcionam nos cartões registrados da comunidade.`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    // Um comando antigo no cache do Discord também deve falhar quando estiver desativado.
    if (i.isChatInputCommand() && !isCommandVisible(cfg(), i.commandName))
      return i.reply({
        content:
          'Este comando e sua função estão desativados no servidor. A equipe pode habilitá-los pelo painel do Taverneiro.',
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    const previous = cooldowns.get(i.user.id) ?? 0;
    if (Date.now() - previous < OPERATION_DEFAULTS.commandCooldownMs)
      return i.reply({
        content: 'Um instante, aventureiro! Aguarde dois segundos entre os pedidos.',
        flags: MessageFlags.Ephemeral,
      });
    cooldowns.set(i.user.id, Date.now());
    if (cooldowns.size > OPERATION_DEFAULTS.commandCooldownMaxEntries)
      for (const [id, t] of cooldowns)
        if (Date.now() - t > OPERATION_DEFAULTS.commandCooldownRetentionMs) cooldowns.delete(id);
    if (activities?.adventures?.wants(i)) return activities.adventures.open(i);
    if (activities?.ticketForms?.wants(i)) return activities.ticketForms.open(i);
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (streamers && i.isButton() && i.customId.startsWith('streamer-review:'))
      return i.editReply(await streamers.handleReviewButton(i));
    if (mesas && (mesaButton || (i.isButton() && i.customId.startsWith('mesa:'))))
      return i.editReply(await mesas.handleButton(i));
    if (
      activities &&
      (activityButton ||
        activityCommandNames.has(i.commandName) ||
        (i.isButton() && i.customId.startsWith('ativ:')))
    ) {
      const result = await activities.handle(i);
      const job = result?._upgradeAction;
      if (job) delete result._upgradeAction;
      const message = await i.editReply(result);
      if (job) {
        job.mensagem = message.id;
        job.canal = i.channelId;
        job.enviado = Date.now();
        activities.save();
      }
      return message;
    }
    if (i.isButton()) {
      const owner =
        i.customId === 'taverna:promocoes'
          ? 'promocoes'
          : i.customId.startsWith('cargo:')
            ? 'cargo_botao'
            : i.customId.startsWith('musica:')
              ? 'musica'
              : null;
      if (owner && !isCommandEnabled(cfg(), owner))
        throw new UserError('Esta função está desativada no painel do Taverneiro.');
      if (i.customId === 'taverna:promocoes') return postOffers(i, cfg());
      if (i.customId.startsWith('cargo:')) {
        const id = i.customId.split(':')[1];
        if (!(state.data.cargosPermitidos ?? []).includes(id))
          throw new UserError('Esse botão de cargo não está mais disponível.');
        const role = await i.guild.roles.fetch(id),
          me = i.guild.members.me ?? (await i.guild.members.fetchMe());
        assertRoleSafe(role, i.guild, me);
        const member = await i.guild.members.fetch(i.user.id);
        if (member.pending)
          throw new UserError('Conclua a triagem de regras do Discord antes de escolher um cargo.');
        if (!me.permissions.has(P.ManageRoles))
          throw new UserError('O bot precisa de Gerenciar cargos para atender este botão.');
        const remove = member.roles.cache.has(id);
        if (remove) await member.roles.remove(role, 'Escolha do próprio membro pelo botão');
        else await member.roles.add(role, 'Escolha do próprio membro pelo botão');
        return i.editReply(
          `✅ Cargo **${text(role.name)}** ${remove ? 'removido' : 'adicionado'}.`,
        );
      }
      if (i.customId.startsWith('musica:')) {
        const result = await music.control(i, i.customId.split(':')[1]);
        return i.editReply(
          result instanceof EmbedBuilder ? { embeds: [result] } : { content: result },
        );
      }
      throw new UserError('Este botão não está disponível. Use /ajuda.');
    }
    const command = commandModules.get(i.commandName);
    if (!command || command.activity) throw new UserError('Comando indisponível. Use /ajuda.');
    return command.execute(i, { client, configStore, state, services, membersEnabled });
  }
  return async (i) => {
    try {
      await handle(i);
    } catch (error) {
      const content = describeCommandError(error, i, cfg());
      if (!(error instanceof UserError))
        console.error(
          `[${new Date().toISOString()}] Falha em ${commandLabel(i)}: ${commandErrorReference(error)}.`,
        );
      try {
        if (i.deferred || i.replied)
          await i.editReply({
            content,
            embeds: [],
            components: [],
            allowedMentions: { parse: [] },
          });
        else
          await i.reply({ content, flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      } catch {}
    }
  };
}

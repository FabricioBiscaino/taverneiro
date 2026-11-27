/** Formulários privados transitórios: respostas seguem apenas para o canal do atendimento. */
import { randomBytes } from 'node:crypto';
import {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  MessageFlags,
  PermissionFlagsBits as P,
} from 'discord.js';
import { ensure } from './activities-core.js';
import { activityFunctionEnabled } from './panel-settings.js';
import { isCommandEnabled } from './command-visibility.js';
import { validateRows } from './upgrade-settings.js';

export class TicketForms {
  constructor(service) {
    this.s = service;
    this.sessions = new Map();
  }
  recognizes(i) {
    return /^tf:[a-f0-9]{24}:(category|submit)$/.test(i.customId ?? '');
  }
  enabled() {
    return (
      this.s.cfg.ativo &&
      isCommandEnabled(this.s.config, 'atendimento') &&
      activityFunctionEnabled(this.s.config, 'atendimento') &&
      this.s.config.melhorias.atendimento.formularios
    );
  }
  wants(i) {
    if (!this.enabled()) return false;
    if (i.isChatInputCommand?.())
      return (
        i.commandName === 'atendimento' &&
        i.options.getSubcommand(false) === 'abrir' &&
        !i.options.getString('assunto') &&
        !i.options.getString('descricao')
      );
    return (
      i.isButton?.() &&
      this.s.acceptsButton(i) &&
      i.customId.startsWith('ativ:painel_atendimento:') &&
      i.customId.endsWith(':abrir')
    );
  }
  async validate(i, session) {
    ensure(
      this.enabled() && i.inGuild() && i.guildId === this.s.config.guildId,
      'Os formulários de atendimento estão desativados ou indisponíveis neste servidor.',
    );
    const member = await this.s.member(i);
    ensure(
      i.channel?.permissionsFor(member)?.has(P.ViewChannel),
      'Você não tem mais acesso ao canal de abertura.',
    );
    if (session) {
      ensure(
        session.user === i.user.id &&
          session.guild === i.guildId &&
          session.channel === i.channelId &&
          session.bot === this.s.client.user.id &&
          session.expires > this.s.now(),
        'Este formulário expirou ou pertence a outra pessoa. Abra um novo atendimento.',
      );
      if (session.source)
        ensure(
          this.s.acceptsButton(session.source),
          'O painel de abertura foi substituído. Use o painel atual.',
        );
      else
        ensure(
          i.channelId === this.s.config.canais.comandos,
          'Use a central de comandos atual para abrir o atendimento.',
        );
    }
  }
  async open(i) {
    await this.validate(i);
    const existing = Object.values(this.s.data.registros).find(
      (r) =>
        r.tipo === 'atendimento' && r.criador === i.user.id && r.status === 'aberto' && r.canal,
    );
    if (existing) {
      this.s.assertTicketChannel(await this.s.client.channels.fetch(existing.canal), existing);
      return i.reply({
        content: `Você já tem um atendimento aberto: <#${existing.canal}>. Complemente o pedido nesse canal.`,
        flags: MessageFlags.Ephemeral,
        allowedMentions: { parse: [] },
      });
    }
    const categories = validateRows(
      'melhorias.atendimento.categorias',
      this.s.config.melhorias.atendimento.categorias,
    );
    ensure(categories.length, 'A equipe precisa cadastrar as categorias de atendimento no painel.');
    for (const [id, row] of this.sessions)
      if (row.expires <= this.s.now() || row.user === i.user.id) this.sessions.delete(id);
    ensure(
      this.sessions.size < 1000,
      'Há muitos formulários abertos. Tente novamente em alguns minutos.',
    );
    const token = randomBytes(12).toString('hex');
    const session = {
      user: i.user.id,
      guild: i.guildId,
      channel: i.channelId,
      bot: this.s.client.user.id,
      expires: this.s.now() + 15 * 60000,
      stage: 'category',
      source: i.isButton?.()
        ? {
            guildId: i.guildId,
            channelId: i.channelId,
            customId: i.customId,
            message: { id: i.message.id, author: { id: i.message.author.id } },
          }
        : null,
    };
    this.sessions.set(token, session);
    try {
      const result = await i.reply({
        content:
          '🛎️ Escolha o assunto do atendimento. O formulário é privado e expira em 15 minutos. Não informe senhas ou códigos de autenticação.',
        flags: MessageFlags.Ephemeral,
        withResponse: true,
        components: [
          new ActionRowBuilder().addComponents(
            new StringSelectMenuBuilder()
              .setCustomId(`tf:${token}:category`)
              .setPlaceholder('Escolha uma categoria')
              .addOptions(categories.map((c) => ({ label: c.nome, value: c.id }))),
          ),
        ],
        allowedMentions: { parse: [] },
      });
      session.message = result?.resource?.message?.id ?? (await i.fetchReply()).id;
    } catch (e) {
      this.sessions.delete(token);
      throw e;
    }
  }
  async handle(i) {
    const [, token, action] = i.customId.split(':');
    const session = this.sessions.get(token);
    ensure(session, 'Este formulário expirou ou o bot reiniciou. Abra um novo atendimento.');
    await this.validate(i, session);
    const categories = validateRows(
      'melhorias.atendimento.categorias',
      this.s.config.melhorias.atendimento.categorias,
    );
    if (action === 'category') {
      ensure(
        i.isStringSelectMenu?.() &&
          i.message?.id === session.message &&
          i.message?.author?.id === session.bot &&
          ['category', 'form'].includes(session.stage),
        'Use o seletor privado original do atendimento.',
      );
      const category = categories.find((c) => c.id === i.values?.[0]);
      ensure(category, 'Essa categoria mudou. Abra um novo atendimento.');
      const modal = new ModalBuilder()
        .setCustomId(`tf:${token}:submit`)
        .setTitle(category.nome.slice(0, 45))
        .addComponents(
          ...category.perguntas.split('\n').map((label, n) =>
            new ActionRowBuilder().addComponents(
              new TextInputBuilder()
                .setCustomId(`resposta_${n}`)
                .setLabel(label)
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(n === 0)
                .setMaxLength(700),
            ),
          ),
        );
      await i.showModal(modal);
      session.category = structuredClone(category);
      session.stage = 'form';
      return;
    }
    ensure(
      i.isModalSubmit?.() && session.stage === 'form',
      'Use o formulário privado original do atendimento.',
    );
    const category = categories.find((c) => c.id === session.category?.id);
    ensure(
      category && JSON.stringify(category) === JSON.stringify(session.category),
      'As perguntas mudaram. Abra um novo atendimento para usar o formulário atual.',
    );
    const answers = category.perguntas
      .split('\n')
      .map((label, n) => {
        const answer = String(i.fields.getTextInputValue(`resposta_${n}`) ?? '').trim();
        ensure(
          answer.length <= 700 && (n !== 0 || answer.length),
          'Preencha a primeira resposta e respeite o limite de 700 caracteres.',
        );
        return `${label}\n${answer || 'Não informado.'}`;
      })
      .join('\n\n');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    return this.s.lock('atendimento:' + i.user.id, async () => {
      await this.validate(i, session);
      ensure(session.stage === 'form', 'Este formulário já foi enviado.');
      const result = await this.s.privateTicket(i, category.nome, answers, {
        categoria: category.id,
        categoriaNome: category.nome,
      });
      session.stage = 'sent';
      this.sessions.delete(token);
      return i.editReply(result);
    });
  }
}

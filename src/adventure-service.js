/** Participação, formulários transitórios e conversão idempotente em grupo/agenda. Nunca conecta à Steam. */
import { randomBytes } from 'node:crypto';
import {
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ActionRowBuilder,
  MessageFlags,
  PermissionFlagsBits as P,
} from 'discord.js';
import { ensure, parseBrasilia, short, integer } from './activities-core.js';
import {
  adventureSettings,
  currentAdventure,
  adventureOpen,
  suggestGame,
  withdrawGame,
  setAdventureChoice,
  startAdventureVote,
  finishAdventureVote,
} from './adventure-core.js';
import { adventureCard } from './adventure-card.js';
import { activityFunctionEnabled } from './panel-settings.js';
import { isCommandEnabled } from './command-visibility.js';
import { publicCode } from './activity-codes.js';
export class AdventureService {
  constructor(service) {
    this.s = service;
    this.sessions = new Map();
  }
  enabled() {
    return (
      this.s.cfg.ativo &&
      isCommandEnabled(this.s.config, 'aventura') &&
      activityFunctionEnabled(this.s.config, 'aventura')
    );
  }
  async guard(i) {
    ensure(
      i.inGuild?.() && i.guildId === this.s.config.guildId,
      'Esta aventura pertence a outro servidor.',
    );
    ensure(
      this.enabled(),
      'Aventuras Esquecidas está desativada. A equipe pode habilitar a função e selecionar seu canal no painel.',
    );
    const member = await this.s.member(i);
    ensure(
      i.channel?.permissionsFor(member)?.has(P.ViewChannel),
      'Você precisa ter acesso ao canal desta interação.',
    );
    return member;
  }
  staff(member) {
    const roles = [
      ...(this.s.cfg.cargosEquipe ?? []),
      ...adventureSettings(this.s.config).cargosResponsaveis,
    ];
    ensure(
      member.permissions.has(P.ManageGuild) || roles.some((id) => member.roles.cache.has(id)),
      'Somente a equipe ou os cargos responsáveis por Aventuras Esquecidas podem gerir rodadas.',
    );
  }
  lookup(id) {
    return this.s.lookup(id, 'aventura');
  }
  recognizes(i) {
    return (
      (i.isStringSelectMenu?.() && /^aventura:/.test(i.customId ?? '')) ||
      (i.isModalSubmit?.() && /^aventura-form:/.test(i.customId ?? ''))
    );
  }
  wants(i) {
    return (
      (i.isChatInputCommand?.() &&
        i.commandName === 'aventura' &&
        i.options.getSubcommand(false) === 'organizar') ||
      (i.isButton?.() && /^ativ:aventura:[1-9]\d{0,8}:indicar$/.test(i.customId ?? ''))
    );
  }
  async canonical(i, r) {
    ensure(
      r.guildId === i.guildId &&
        r.canal === i.channelId &&
        r.mensagem === i.message?.id &&
        i.message?.author?.id === this.s.client.user.id,
      'Este controle não pertence ao cartão ativo desta rodada.',
    );
    await this.s.channel('aventuras', i.guild, r.canal);
  }
  async advance(r) {
    if (!adventureOpen(r) || this.s.now() < r.encerra) return;
    if (r.fase === 'indicacoes') startAdventureVote(r, this.s.now());
    else if (r.fase === 'votacao') finishAdventureVote(r, this.s.now());
    else return;
    this.s.save();
    await this.s.publish(r);
  }
  async tick() {
    if (!this.enabled()) return;
    for (const r of Object.values(this.s.data.registros).filter(
      (r) => adventureOpen(r) && r.guildId === this.s.config.guildId,
    )) {
      try {
        await this.s.lock('registro:' + r.id, async () => {
          if (this.enabled()) await this.advance(r);
        });
      } catch (error) {
        this.s.recordFailure('aventura', error);
      }
    }
  }
  async command(i) {
    const member = await this.guard(i),
      action = i.options.getSubcommand(false),
      s = this.s;
    return s.lock('aventura:rodadas', async () => {
      const r = currentAdventure(s);
      if (action === 'abrir') {
        this.staff(member);
        ensure(
          !r || !adventureOpen(r),
          'Já existe uma rodada aberta. Encerre-a antes de abrir outra.',
        );
        await s.channel('aventuras', i.guild);
        const cfg = adventureSettings(s.config),
          round = s.record('aventura', {
            criador: i.user.id,
            fase: 'indicacoes',
            encerra: s.now() + cfg.indicacoesHoras * 3600000,
            votacaoHoras: cfg.votacaoHoras,
            limitePorMembro: cfg.limitePorMembro,
            sequenciaJogos: 0,
            jogos: [],
            tenho: {},
            interessados: {},
            votos: {},
            candidatos: [],
          });
        return s.reply(`📜 Rodada ${publicCode(round)} aberta: ${await s.publish(round)}`);
      }
      ensure(r, 'A equipe ainda não abriu uma rodada de Aventuras Esquecidas.');
      return s.lock('registro:' + r.id, async () => {
        if (['lista', 'resultado'].includes(action)) {
          await this.advance(r);
          const payload = adventureCard(r);
          payload.components = [];
          return payload;
        }
        if (action === 'indicar') {
          await this.advance(r);
          suggestGame(r, i.user.id, i.options.getString('jogo', true), s.now(), r.limitePorMembro);
        } else if (action === 'retirar') {
          await this.advance(r);
          withdrawGame(r, i.user.id, i.options.getString('jogo'), s.now());
        } else if (action === 'votar') {
          this.staff(member);
          if (r.fase === 'votacao' && s.now() >= r.encerra) finishAdventureVote(r, s.now());
          startAdventureVote(r, s.now());
        } else if (action === 'encerrar') {
          this.staff(member);
          ensure(adventureOpen(r), 'Esta rodada já foi encerrada.');
          r.motivo = short(i.options.getString('motivo', true), 1, 300);
          r.fase = 'encerrada';
          r.status = 'concluido';
          r.encerradoEm = s.now();
          r.sujo = true;
        } else ensure(false, 'Use /aventura organizar no Discord para abrir o formulário.');
        s.save();
        return s.reply(`✅ Rodada atualizada: ${await s.publish(r)}`);
      });
    });
  }
  async button(i, r, action) {
    await this.guard(i);
    await this.canonical(i, r);
    ensure(action === 'sair', 'Use o botão Indicar jogo para abrir o formulário.');
    ensure(adventureOpen(r), 'Esta rodada foi encerrada.');
    delete r.interessados[i.user.id];
    r.sujo = true;
    this.s.save();
    await this.s.publish(r);
    return this.s.reply(
      'Seu interesse foi retirado. Seus jogos possuídos e seu voto foram mantidos.',
    );
  }
  async open(i) {
    const member = await this.guard(i),
      s = this.s;
    const r = i.isButton?.() ? this.lookup(i.customId.split(':')[2]) : currentAdventure(s);
    ensure(r, 'A equipe ainda não abriu esta rodada.');
    return s.lock('registro:' + r.id, async () => {
      const indicating = i.isButton?.();
      let organizer = i.user.id;
      if (indicating) {
        ensure(s.acceptsButton(i), 'Este botão não pertence ao cartão ativo.');
        await this.canonical(i, r);
        await this.advance(r);
        ensure(
          adventureOpen(r) && r.fase === 'indicacoes' && s.now() < r.encerra,
          'O prazo de indicações terminou.',
        );
      } else {
        ensure(
          i.channelId === s.config.canais.comandos,
          'Abra o formulário na central de comandos do bot.',
        );
        this.staff(member);
        await this.advance(r);
        ensure(
          adventureOpen(r) && ['resultado', 'organizada'].includes(r.fase) && r.vencedor,
          'Conclua uma votação com vencedor único antes de organizar a jogatina.',
        );
        organizer = i.options.getUser('organizador')?.id ?? i.user.id;
      }
      for (const [key, value] of this.sessions)
        if (value.expira <= s.now() || value.user === i.user.id) this.sessions.delete(key);
      ensure(
        this.sessions.size < 1000,
        'Há muitos formulários abertos. Tente novamente em alguns minutos.',
      );
      const token = randomBytes(16).toString('hex');
      const session = {
        user: i.user.id,
        guild: i.guildId,
        channel: i.channelId,
        record: r.id,
        action: indicating ? 'indicar' : 'organizar',
        message: indicating ? r.mensagem : null,
        winner: r.vencedor ?? null,
        organizer,
        expira: s.now() + 900000,
      };
      this.sessions.set(token, session);
      const modal = new ModalBuilder()
        .setCustomId('aventura-form:' + token)
        .setTitle(indicating ? 'Indicar jogo' : 'Organizar a jogatina');
      const inputs = indicating
        ? [['jogo', 'Jogo que você possui', 80, true]]
        : [
            ['horario', 'Brasília: AAAA-MM-DD HH:MM', 16, true],
            ['vagas', 'Vagas do grupo (2 a 32)', 2, true],
            ['horas', 'Duração na agenda, horas (1 a 24)', 2, true],
            ['detalhes', 'Detalhes da partida (opcional)', 600, false],
          ];
      for (const [id, label, max, required] of inputs)
        modal.addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId(id)
              .setLabel(label)
              .setStyle(id === 'detalhes' ? TextInputStyle.Paragraph : TextInputStyle.Short)
              .setMaxLength(max)
              .setRequired(required),
          ),
        );
      try {
        await i.showModal(modal);
      } catch (error) {
        this.sessions.delete(token);
        throw error;
      }
    });
  }
  async handle(i) {
    const member = await this.guard(i),
      s = this.s;
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (i.isStringSelectMenu?.()) {
      const match = /^aventura:([1-9]\d{0,8}):(tenho|quero|votar)$/.exec(i.customId);
      ensure(match, 'Controle de aventura inválido.');
      const r = this.lookup(match[1]);
      return s.lock('registro:' + r.id, async () => {
        await this.canonical(i, r);
        await this.advance(r);
        setAdventureChoice(r, i.user.id, match[2], i.values, s.now());
        s.save();
        await s.publish(r);
        return i.editReply(
          s.reply(
            match[2] === 'votar'
              ? '🗳️ Seu voto foi registrado. Você pode trocá-lo até o prazo.'
              : '✅ Suas escolhas foram atualizadas. Interesse não reserva vaga na partida.',
          ),
        );
      });
    }
    const token = String(i.customId).slice('aventura-form:'.length),
      session = this.sessions.get(token);
    // Um envio consome o formulário; falhas exigem abrir outro, impedindo repetição e cópia.
    ensure(
      session &&
        /^[a-f0-9]{32}$/.test(token) &&
        session.user === i.user.id &&
        session.guild === i.guildId &&
        session.channel === i.channelId &&
        session.expira > s.now(),
      'Este formulário expirou ou pertence a outra pessoa. Abra um novo formulário.',
    );
    this.sessions.delete(token);
    const r = this.lookup(session.record);
    return s.lock('registro:' + r.id, async () => {
      if (session.action === 'indicar') {
        ensure(
          r.mensagem === session.message,
          'O cartão foi substituído. Abra o formulário novamente.',
        );
        const channel = await s.channel('aventuras', i.guild, r.canal),
          message = await channel.messages.fetch(session.message);
        ensure(message.author.id === s.client.user.id, 'O cartão não pertence ao Taverneiro.');
        await this.advance(r);
        suggestGame(r, i.user.id, i.fields.getTextInputValue('jogo'), s.now(), r.limitePorMembro);
        s.save();
        await s.publish(r);
        return i.editReply(
          s.reply(
            '✅ Jogo indicado. Você foi marcado como proprietário; o interesse em participar é uma escolha separada.',
          ),
        );
      }
      this.staff(member);
      ensure(r.vencedor === session.winner, 'O resultado mudou. Abra outro formulário.');
      const result = await this.organize(i, r, session.organizer);
      return i.editReply(result);
    });
  }
  async organize(i, r, organizer) {
    const s = this.s;
    ensure(
      adventureOpen(r) && ['resultado', 'organizada'].includes(r.fase) && r.vencedor,
      'A rodada precisa estar aberta e ter vencedor único.',
    );
    ensure(
      isCommandEnabled(s.config, 'grupo') &&
        activityFunctionEnabled(s.config, 'grupo') &&
        isCommandEnabled(s.config, 'agenda') &&
        activityFunctionEnabled(s.config, 'agenda'),
      'Ative Formar Grupo e Agenda no painel antes de organizar esta jogatina.',
    );
    await s.channel('grupos', i.guild);
    await s.channel('agenda', i.guild);
    const owner = await i.guild.members.fetch(organizer);
    ensure(
      !owner.user.bot && !owner.pending && !owner.isCommunicationDisabled?.(),
      'Escolha um organizador humano que tenha concluído a triagem e não esteja em tempo de espera.',
    );
    const start = parseBrasilia(i.fields.getTextInputValue('horario'), s.now());
    const slots = Number(i.fields.getTextInputValue('vagas')),
      hours = Number(i.fields.getTextInputValue('horas'));
    integer(slots, 2, 32, 'Vagas');
    integer(hours, 1, 24, 'Horas');
    const details = short(
      i.fields.getTextInputValue('detalhes') || 'Partida escolhida em Aventuras Esquecidas.',
      1,
      600,
    );
    const game = r.jogos.find((g) => g.id === r.vencedor);
    ensure(game, 'O jogo vencedor não está mais disponível.');
    ensure(this.enabled(), 'Aventuras Esquecidas foi desativada durante a operação.');
    r.convertido ??= {};
    const records = {};
    for (const tipo of ['grupo', 'agenda']) {
      records[tipo] = Object.values(s.data.registros).find(
        (item) =>
          item.tipo === tipo && item.guildId === s.config.guildId && item.origemAventura === r.id,
      );
      ensure(
        records[tipo] || !r.convertido[tipo],
        'Um registro desta jogatina foi removido ou expurgado. Ele não será recriado. Crie uma nova partida pelos comandos de grupo e agenda.',
      );
      if (!records[tipo])
        s.quota(
          s.data.registros,
          organizer,
          tipo === 'grupo' ? 3 : 10,
          (item) => item.tipo === tipo && ['aberto', 'em_jogo'].includes(item.status),
        );
    }
    for (const tipo of ['grupo', 'agenda']) {
      const child =
        records[tipo] ??
        s.record(
          tipo,
          tipo === 'grupo'
            ? {
                origemAventura: r.id,
                criador: organizer,
                jogo: game.titulo,
                inicio: start,
                capacidade: slots,
                inscritos: [organizer],
                espera: [],
                detalhes: details,
              }
            : {
                origemAventura: r.id,
                criador: organizer,
                titulo: 'Aventuras Esquecidas: ' + game.titulo,
                inicio: start,
                fim: start + hours * 3600000,
                descricao: details,
                presencas: {},
                voz: '',
              },
        );
      r.convertido[tipo] = child.id;
      records[tipo] = child;
      s.save();
    }
    r.fase = 'organizada';
    r.sujo = true;
    s.save();
    r.grupoUrl = await s.publish(records.grupo);
    r.agendaUrl = await s.publish(records.agenda);
    s.save();
    await s.publish(r);
    return s.reply(
      `⚔️ Grupo: ${r.grupoUrl}\n📅 Agenda: ${r.agendaUrl}\nOs interessados precisam confirmar presença no grupo. Novos envios deste formulário reutilizam esses registros; não reagendam a partida.`,
    );
  }
}

import { publicCode } from './activity-codes.js';
/** Extensões de agenda, mentoria, conquistas, colaboração e atendimento. Preferências no painel. */
import { ensure, parseBrasilia, keyFor, nextId, ACHIEVEMENTS } from './activities-core.js';
import { plain, mention, stamp } from './activities-cards.js';
import { field } from './upgrade-ui.js';
import { xpDay } from './xp.js';
import { grantEventBonus } from './xp-event-bonus.js';
import { prepareRecurringNative } from './agenda-recurring.js';
export function availability(days, start, end) {
  const list = [
    ...new Set(
      days
        .split(/[,; ]+/)
        .filter(Boolean)
        .map(Number),
    ),
  ];
  const minute = (t) =>
    /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3)) : NaN;
  const a = minute(start),
    b = minute(end);
  ensure(
    list.length &&
      list.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) &&
      Number.isInteger(a) &&
      Number.isInteger(b) &&
      a !== b,
    'Informe dias de 1 (segunda) a 7 (domingo) e horários HH:MM diferentes.',
  );
  const slots = [];
  for (const day of list) {
    const base = (day - 1) * 1440;
    slots.push([base + a, base + (b > a ? b : 1440)]);
    if (b < a) {
      const next = (day % 7) * 1440;
      slots.push([next, next + b]);
    }
  }
  return { dias: list, inicio: start, fim: end, slots };
}
export function matching(a, b) {
  const reasons = [];
  let score = 0;
  const overlap = (a.disponibilidade?.slots ?? []).reduce(
    (sum, x) =>
      sum +
      (b.disponibilidade?.slots ?? []).reduce(
        (v, y) => v + Math.max(0, Math.min(x[1], y[1]) - Math.max(x[0], y[0])),
        0,
      ),
    0,
  );
  if (overlap) {
    reasons.push(`${overlap} min de disponibilidade semanal em comum`);
    score += 3;
  }
  if (a.estilo && b.estilo && keyFor(a.estilo) === keyFor(b.estilo)) {
    score++;
    reasons.push('mesmo estilo declarado');
  }
  if (a.microfone != null && b.microfone === a.microfone) {
    score++;
    reasons.push(a.microfone ? 'ambos usam microfone' : 'ambos preferem sem microfone');
  }
  return { score, reasons };
}
export function availabilityText(profile) {
  const d = profile.disponibilidade;
  if (!d) return profile.horarios || 'A combinar';
  const names = ['segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo'];
  return d.dias.map((n) => names[n - 1]).join(', ') + ` • ${d.inicio} às ${d.fim} (Brasília)`;
}
export function playlistPermission(list, user, action) {
  return (
    list.criador === user ||
    !!list.colaboradores?.[user]?.[
      {
        adicionar: 'adicionar',
        reordenar: 'reorganizar',
        embaralhar: 'reorganizar',
        remover: 'remover',
      }[action]
    ]
  );
}
export class FeatureExtensions {
  constructor(up) {
    this.up = up;
    this.s = up.s;
  }
  custom(user, criterion, by = 'automatico', only) {
    if (!this.up.enabled('conquista')) return;
    const book = (this.s.data.conquistas[user] ??= {});
    let changed = false;
    for (const t of this.up.cfg.conquistas.modelos) {
      if (t.criterio !== criterion || (only && t.id !== only) || book['custom:' + t.id]) continue;
      book['custom:' + t.id] = { data: this.s.now(), por: by, modelo: structuredClone(t) };
      changed = true;
    }
    if (changed) this.s.save();
  }
  syncAchievements() {
    const map = {
      primeiro_grupo: 'grupo',
      primeiro_evento: 'presenca',
      primeiro_quiz: 'quiz',
      campeao: 'campeonato',
      mentor: 'mentor',
      destaque: 'destaque',
    };
    for (const [uid, items] of Object.entries(this.s.data.conquistas))
      for (const key of Object.keys(items)) if (map[key]) this.custom(uid, map[key]);
  }
  async command(i) {
    const s = this.s,
      o = i.options,
      sub = o.getSubcommand(false),
      name = i.commandName;
    if (name === 'perfil' && sub === 'disponibilidade') {
      const p = s.data.perfis[i.user.id];
      ensure(p, 'Crie seu perfil com /perfil definir.');
      p.disponibilidade = availability(
        o.getString('dias', true),
        o.getString('inicio', true),
        o.getString('fim', true),
      );
      s.save();
      return s.reply(
        'Disponibilidade semanal salva no horário de Brasília. Sua escolha de visibilidade foi preservada.',
      );
    }
    if (name === 'perfil' && sub === 'compativeis') {
      const me = s.data.perfis[i.user.id];
      ensure(me, 'Cadastre seu perfil primeiro.');
      const game = keyFor(o.getString('jogo', true)),
        rows = [];
      for (const [id, p] of Object.entries(s.data.perfis)) {
        if (id === i.user.id || !p.publico || !p.jogos?.some((g) => keyFor(g).includes(game)))
          continue;
        const m = await i.guild.members.fetch(id).catch((e) => {
          if (e.code === 10007) return null;
          throw e;
        });
        if (!m || m.pending) continue;
        const result = matching(me, p);
        if (result.score) rows.push({ id, ...result });
      }
      rows.sort((a, b) => b.score - a.score);
      return s.view(
        '🎮 Companhia com preferências em comum',
        rows
          .slice(0, 12)
          .map((r) => `${mention(r.id)} — ${r.reasons.map(plain).join('; ')}`)
          .join('\n\n') ||
          'Nenhum perfil público tem preferências comparáveis. Cadastre disponibilidade, estilo e microfone ou use /perfil buscar.',
      );
    }
    if (name === 'mentor' && sub === 'agendar') {
      const r = s.data.pedidosMentoria[o.getString('codigo', true)];
      ensure(
        r && r.mentor === i.user.id && r.status === 'aceito',
        'Somente o mentor pode propor uma sessão para um pedido aceito.',
      );
      ensure(
        !r.sessao || ['outra_data', 'proposta'].includes(r.sessao.status),
        'Esta sessão já foi confirmada.',
      );
      r.sessao = {
        inicio: parseBrasilia(o.getString('horario', true), s.now()),
        minutos: o.getInteger('minutos', true),
        status: 'proposta',
        geracao: (r.sessao?.geracao ?? 0) + 1,
      };
      s.save();
      await this.up.queueAction(
        `mentor:sessao:${r.id}:${r.sessao.geracao}`,
        r.criador,
        'mentor',
        r.id,
        [
          ['sessao_sim', 'Confirmar sessão'],
          ['sessao_nao', 'Combinar outro horário'],
        ],
        `🤝 **Proposta de mentoria**\n**Game:** ${plain(r.jogo)}\n**Mentor:** ${mention(r.mentor)}\n**Data:** ${stamp(r.sessao.inicio)}\n**Duração:** ${r.sessao.minutos} min\nA oferta pública de disponibilidade continua separada desta sessão.`,
        { generation: r.sessao.geracao, expires: r.sessao.inicio },
      );
      return s.reply(
        'Proposta salva. O aprendiz precisa aceitar o horário; poderá consultar /mentor sessao caso a DM esteja bloqueada.',
      );
    }
    if (name === 'mentor' && ['sessao', 'confirmar_sessao', 'outro_horario'].includes(sub)) {
      const r = s.data.pedidosMentoria[o.getString('codigo', true)];
      ensure(
        r && (r.criador === i.user.id || r.mentor === i.user.id) && r.sessao,
        'Sessão não encontrada para você.',
      );
      if (sub !== 'sessao')
        return s.reply(
          await this.mentorAnswer(r, i.user.id, sub === 'confirmar_sessao', r.sessao.geracao),
        );
      return s.view(
        '🤝 Sessão de mentoria',
        `**Game:** ${plain(r.jogo)}\n**Data:** ${stamp(r.sessao.inicio)}\n**Duração:** ${r.sessao.minutos} min\n**Situação:** ${plain(r.sessao.status)}\nPara responder: /mentor confirmar_sessao ou /mentor outro_horario com o código ${publicCode(r)}.`,
      );
    }
    if (name === 'agenda' && sub === 'recorrencia') {
      const r = s.lookup(o.getString('codigo', true), 'agenda');
      s.owner(i, r);
      ensure(r.status === 'aberto' && r.inicio > s.now(), 'Escolha uma edição futura aberta.');
      const frequency = o.getString('intervalo', true);
      ensure(
        ['semanal', 'quinzenal', 'mensal'].includes(frequency),
        'Escolha uma frequência válida.',
      );
      ensure(!r.serie, 'Esta edição já pertence a uma série.');
      const id = nextId(s.data);
      this.up.data.series[id] = {
        id,
        criador: r.criador,
        frequencia: frequency,
        titulo: r.titulo,
        descricao: r.descricao,
        duracao: r.fim - r.inicio,
        voz: r.voz ?? '',
        palco: r.palco === true,
        nativo: !!r.eventoDiscord,
        proxima: nextOccurrence(r.inicio, frequency),
        ativo: true,
        criado: s.now(),
      };
      r.serie = id;
      s.save();
      return s.reply(
        'Recorrência criada. Cada edição terá confirmações próprias. Cancelar uma edição não encerra a série.',
      );
    }
    if (name === 'agenda' && sub === 'parar_recorrencia') {
      const r = s.lookup(o.getString('codigo', true), 'agenda');
      s.owner(i, r);
      const series = this.up.data.series[r.serie];
      ensure(series, 'Esta atividade não pertence a uma série.');
      series.ativo = false;
      series.encerradoEm = s.now();
      s.save();
      return s.reply(
        'Recorrência encerrada. Edições já publicadas permanecem; use /agenda cancelar para cancelar uma edição específica.',
      );
    }
    if (['agenda', 'campeonato'].includes(name) && sub === 'bonus') {
      s.staff(i);
      const r = s.lookup(o.getString('codigo', true), name);
      ensure(
        r.inicio <= s.now() && r.status !== 'cancelado',
        'Confirme a presença após o início de uma atividade válida.',
      );
      ensure(
        this.up.enabled('xp') && s.services.xp?.engine,
        'O sistema de XP precisa estar ativo.',
      );
      const ids = [...new Set(o.getString('participantes', true).match(/\d{17,20}/g) ?? [])];
      ensure(ids.length && ids.length <= 32, 'Informe de 1 a 32 participantes por menção ou ID.');
      const roster =
        name === 'agenda'
          ? Object.keys(r.presencas ?? {}).filter((id) => r.presencas[id] === 'sim')
          : r.inscritos;
      ensure(
        ids.every((id) => roster.includes(id)),
        'Todos precisam estar inscritos ou ter confirmado presença nesta atividade.',
      );
      for (const id of ids) {
        const m = await i.guild.members.fetch(id);
        ensure(!m.user.bot && !m.pending, 'Escolha membros com acesso liberado.');
      }
      const amount = o.getInteger('pontos') ?? this.up.cfg.xp.bonusEvento;
      ensure(
        amount > 0 && amount <= this.up.cfg.xp.maximoEvento,
        'O bônus ultrapassa o limite configurado por evento.',
      );
      const key = `bonus:preview:${r.id}:${i.user.id}:${s.now()}`;
      const job = await this.up.queueAction(
        key,
        i.user.id,
        name,
        r.id,
        [['bonus', 'Confirmar presença e conceder XP']],
        `🎖️ **Revisão do bônus de presença**\n**Atividade:** ${plain(r.titulo ?? r.jogo)}\n**Participantes presentes:** ${ids.map(mention).join(', ')}\n**Bônus solicitado:** ${amount} XP por pessoa\n**Limite diário:** ${this.up.cfg.xp.limiteDiario} XP\nConfirme somente quem realmente participou. Repetições desta atividade não concedem XP novamente.`,
        { expires: s.now() + 15 * 60000, details: { ids, amount } },
      );
      job.enviado = s.now();
      s.save();
      return {
        ...s.view('🎖️ Confirme o bônus', job.content),
        components: (await import('./upgrade-ui.js')).actionButtons(job.token, job.actions),
        _upgradeAction: job,
      };
    }
    if (name === 'conquista' && sub === 'personalizada') {
      s.staff(i);
      const uid = o.getUser('membro', true).id,
        t = this.up.cfg.conquistas.modelos.find((t) => t.id === o.getString('titulo', true));
      ensure(
        t && t.criterio === 'manual',
        'Escolha o identificador de uma conquista manual cadastrada no painel.',
      );
      const m = await i.guild.members.fetch(uid);
      ensure(!m.user.bot, 'Selecione uma pessoa.');
      this.custom(uid, 'manual', i.user.id, t.id);
      return s.reply(
        'Conquista honorária registrada. Não altera permissões ou cargos administrativos.',
      );
    }
    if (name === 'playlist' && sub === 'colaborar') {
      const list = s.data.playlists[o.getString('codigo', true)];
      ensure(
        list && list.criador === i.user.id && !list.exclusaoPendente,
        'Somente o autor pode convidar colaboradores de uma lista ativa.',
      );
      const uid = o.getUser('membro', true).id,
        m = await i.guild.members.fetch(uid);
      ensure(
        uid !== i.user.id && !m.user.bot && !m.pending,
        'Escolha outro membro com acesso liberado.',
      );
      const permissions = {
        adicionar: !!o.getBoolean('adicionar'),
        reorganizar: !!o.getBoolean('reorganizar'),
        remover: !!o.getBoolean('remover'),
      };
      ensure(
        Object.values(permissions).some(Boolean),
        'Selecione pelo menos uma permissão para o convite.',
      );
      const revision = (list.convitesVersao ??= {});
      revision[uid] = (revision[uid] ?? 0) + 1;
      s.save();
      await this.up.queueAction(
        `playlist:convite:${list.id}:${uid}:${revision[uid]}`,
        uid,
        'playlist',
        list.id,
        [
          ['colaborar', 'Aceitar colaboração'],
          ['recusar', 'Recusar'],
        ],
        `🎶 ${mention(list.criador)} convidou você para colaborar em **${plain(list.titulo)}**.\nPermissões: ${Object.keys(
          permissions,
        )
          .filter((k) => permissions[k])
          .join(
            ', ',
          )}.\nVocê terá acesso à lista pessoal; excluir a lista inteira continua exclusivo do autor.`,
        { details: { permissions, owner: list.criador, revision: revision[uid] } },
      );
      return s.reply(
        'Convite privado enviado à fila. As permissões serão concedidas somente após o aceite.',
      );
    }
    if (name === 'playlist' && sub === 'revogar_colaborador') {
      const list = s.data.playlists[o.getString('codigo', true)];
      ensure(list?.criador === i.user.id, 'Somente o autor pode revogar.');
      const uid = o.getUser('membro', true).id;
      delete list.colaboradores?.[uid];
      (list.convitesVersao ??= {})[uid] = (list.convitesVersao?.[uid] ?? 0) + 1;
      s.save();
      return s.reply('Colaboração e convites anteriores revogados.');
    }
    if (name === 'atendimento' && sub === 'fila') {
      s.staff(i);
      const rows = Object.values(s.data.registros)
        .filter((r) => r.tipo === 'atendimento' && r.status === 'aberto')
        .sort((a, b) => a.criado - b.criado);
      const ratings = Object.values(this.up.data.avaliacoes);
      return s.view(
        '🛎️ Fila privada da Guarda',
        rows
          .slice(0, 15)
          .map(
            (r) =>
              `**Protocolo ${publicCode(r)}** • ${mention(r.criador)}\n**Estado:** ${plain(r.situacao ?? (r.responsavel ? 'em atendimento' : 'aguardando equipe'))}\n**Responsável:** ${r.responsavel ? mention(r.responsavel) : 'a definir'} • **Abertura:** ${stamp(r.criado)}\n<#${r.canal}>`,
          )
          .join('\n\n') +
          `\n\n**Avaliações recebidas:** ${ratings.length}${ratings.length ? ' • média ' + (ratings.reduce((n, r) => n + r.nota, 0) / ratings.length).toFixed(1) + '/5' : ''}`,
      );
    }
    if (name === 'atendimento' && sub === 'situacao') {
      s.staff(i);
      const r = s.lookup(o.getString('codigo', true), 'atendimento');
      ensure(r.status === 'aberto', 'O atendimento foi encerrado.');
      r.situacao = o.getString('estado', true);
      ensure(
        ['aguardando equipe', 'em atendimento', 'aguardando membro'].includes(r.situacao),
        'Estado inválido.',
      );
      s.save();
      await s.publish(r);
      return s.reply('Situação do atendimento atualizada.');
    }
    if (name === 'atendimento' && sub === 'avaliacoes') {
      s.staff(i);
      return s.view(
        '⭐ Avaliações privadas',
        Object.values(this.up.data.avaliacoes)
          .slice(-15)
          .map(
            (a) =>
              `**Protocolo ${a.protocolo ?? a.registro}: ${a.nota}/5**\n${plain(a.comentario || 'Sem comentário')}\n${stamp(a.data)}`,
          )
          .join('\n\n') || 'Nenhuma avaliação recebida.',
      );
    }
    if (name === 'campeonato' && sub === 'prazo') {
      const r = s.lookup(o.getString('codigo', true), 'campeonato');
      s.owner(i, r);
      const m = r.rodadas
        .at(-1)
        ?.find((m) => m.id.toLowerCase() === o.getString('confronto', true).toLowerCase());
      ensure(m && !m.vencedor, 'Confronto atual não encontrado ou já finalizado.');
      m.prazo = s.now() + o.getInteger('horas', true) * 3600000;
      m.prazoVersao = (m.prazoVersao ?? 0) + 1;
      m.atrasoAvisado = false;
      s.save();
      return s.reply(
        `Prazo do confronto atualizado para ${stamp(m.prazo)}. Nenhum vencedor será atribuído automaticamente.`,
      );
    }
    return undefined;
  }
  async mentorAnswer(r, user, yes, generation) {
    ensure(
      r?.criador === user &&
        r.status === 'aceito' &&
        r.sessao?.status === 'proposta' &&
        r.sessao.geracao === generation &&
        r.sessao.inicio > this.s.now(),
      'A proposta não está mais disponível para você.',
    );
    r.sessao.status = yes ? 'confirmada' : 'outra_data';
    this.s.save();
    await this.up.notify(
      `mentor:resposta:${r.id}:${generation}`,
      r.mentor,
      'mentor',
      `A sessão de **${plain(r.jogo)}** foi ${yes ? 'confirmada' : 'devolvida para combinar outro horário'} pelo aprendiz.`,
      { record: r.id },
    );
    return yes
      ? 'Sessão confirmada. Vocês receberão lembretes.'
      : 'Pedido de outro horário registrado. O mentor poderá enviar uma nova proposta.';
  }
  async action(i, j, action) {
    const s = this.s;
    if (j.func === 'mentor')
      return this.mentorAnswer(
        s.data.pedidosMentoria[j.record],
        i.user.id,
        action === 'sessao_sim',
        j.generation,
      );
    if (j.func === 'playlist') {
      const list = s.data.playlists[j.record];
      ensure(
        list &&
          !list.exclusaoPendente &&
          list.criador === j.details.owner &&
          list.convitesVersao?.[i.user.id] === j.details.revision,
        'O convite da playlist foi revogado ou a lista foi excluída.',
      );
      if (action === 'colaborar') (list.colaboradores ??= {})[i.user.id] = j.details.permissions;
      s.save();
      return action === 'colaborar'
        ? 'Colaboração aceita. Use os comandos de playlist autorizados na central.'
        : 'Convite recusado.';
    }
    if (action === 'bonus') {
      const guild = i.guild ?? s.client.guilds.cache.get(s.config.guildId);
      ensure(await this.up.isStaffId(i.user.id), 'Somente a equipe pode confirmar bônus.');
      ensure(this.up.enabled('xp'), 'XP está pausado.');
      const r = s.data.registros[j.record];
      ensure(
        r && r.status !== 'cancelado' && r.inicio <= s.now(),
        'Atividade inválida para bônus.',
      );
      const roster =
        r.tipo === 'agenda'
          ? Object.keys(r.presencas ?? {}).filter((id) => r.presencas[id] === 'sim')
          : r.inscritos;
      ensure(
        j.details.ids.every((id) => roster.includes(id)),
        'A lista de participantes mudou. Gere outra revisão.',
      );
      const engine = s.services.xp?.engine;
      ensure(engine, 'XP indisponível.');
      const results = [];
      for (const uid of j.details.ids) {
        const m = await guild.members.fetch(uid);
        ensure(!m.user.bot && !m.pending, 'Um participante não tem mais acesso liberado.');
        const result = grantEventBonus(
          engine,
          `${r.tipo}:${r.id}`,
          uid,
          j.details.amount,
          this.up.cfg.xp,
          s.now(),
          m.displayName,
        );
        results.push(`${mention(uid)}: ${result} XP`);
        if (result) {
          this.custom(uid, 'evento', i.user.id);
          await s.services.xp.syncMemberRole?.(m);
        }
      }
      return 'Bônus processado com proteção contra repetição:\n' + results.join('\n');
    }
    if (action === 'avaliar') {
      const r = s.data.registros[j.record];
      ensure(
        this.up.cfg.atendimento.avaliacoes &&
          r?.criador === i.user.id &&
          r.status === 'concluido' &&
          !this.up.data.avaliacoes[r.id],
        'Este atendimento não está disponível para sua avaliação.',
      );
      const nota = Number(field(i, 'nota'));
      ensure(Number.isInteger(nota) && nota >= 1 && nota <= 5, 'Informe uma nota entre 1 e 5.');
      this.up.data.avaliacoes[r.id] = {
        registro: r.id,
        protocolo: publicCode(r),
        nota,
        comentario: field(i, 'comentario').slice(0, 500),
        data: s.now(),
        criador: i.user.id,
      };
      s.save();
      return 'Obrigado! Sua avaliação fica disponível somente para a equipe.';
    }
    throw new Error('Ação de participação desconhecida');
  }
  async ticketClosed(r) {
    if (this.up.cfg.atendimento.avaliacoes)
      await this.up.queueAction(
        `atendimento:avaliar:${r.id}`,
        r.criador,
        'atendimento',
        r.id,
        [['avaliar', 'Avaliar atendimento']],
        `Seu atendimento **${publicCode(r)}** foi encerrado. Se desejar, envie uma nota de 1 a 5 e um comentário. Somente a equipe verá a avaliação.`,
        { expires: this.s.now() + 7 * 86400000 },
      );
  }
  async tick() {
    const s = this.s,
      now = s.now();
    if (this.up.enabled('conquista')) this.syncAchievements();
    const xp = s.services.xp?.engine;
    if (xp) {
      let dirty = false;
      for (const [key, receipt] of Object.entries(xp.store.data.bonusEventos ?? {}))
        if (receipt.data < now - 10 * 86400000 && !s.data.registros[receipt.evento.split(':')[1]]) {
          delete xp.store.data.bonusEventos[key];
          dirty = true;
        }
      if (dirty) xp.store.save();
    }
    if (this.up.enabled('agenda'))
      for (const r of Object.values(s.data.registros))
        if (r.tipo === 'agenda' && r.nativoPendente)
          try {
            await prepareRecurringNative(s, r);
          } catch (e) {
            s.recordFailure('agenda_recorrente', e);
          }
    if (this.up.enabled('mentor'))
      for (const r of Object.values(s.data.pedidosMentoria)) {
        const session = r.sessao;
        if (r.status !== 'aceito' || session?.status !== 'confirmada') continue;
        for (const minutes of [
          this.up.cfg.mentor.primeiroLembrete,
          this.up.cfg.mentor.segundoLembrete,
        ])
          if (now >= session.inicio - minutes * 60000 && now < session.inicio)
            for (const uid of [r.criador, r.mentor])
              await this.up.notify(
                `mentor:lembrete:${r.id}:${session.geracao}:${minutes}:${uid}`,
                uid,
                'mentor',
                `🤝 Sua mentoria de **${plain(r.jogo)}** começa ${stamp(session.inicio)}. Duração: ${session.minutos} min.`,
                { record: r.id, expires: session.inicio },
              );
      }
    if (this.up.enabled('atendimento'))
      for (const r of Object.values(s.data.registros))
        if (
          r.tipo === 'atendimento' &&
          r.status === 'concluido' &&
          now - (r.encerrado ?? 0) < 7 * 86400000
        )
          await this.ticketClosed(r);
    if (this.up.enabled('campeonato'))
      for (const r of Object.values(s.data.registros)) {
        if (r.tipo !== 'campeonato' || r.status !== 'andamento') continue;
        for (const m of r.rodadas.at(-1) ?? []) {
          if (m.vencedor) continue;
          if (!m.prazo) {
            m.prazo = now + this.up.cfg.campeonatos.prazoHoras * 3600000;
            s.save();
          }
          if (now >= m.prazo && !m.atrasoAvisado) {
            await this.up.notifyStaff(
              'campeonato',
              `O confronto ${m.id} do campeonato **${plain(r.titulo)}** passou do prazo. A equipe deve conferir; nenhum vencedor foi escolhido.`,
              r.id,
            );
            m.atrasoAvisado = true;
            s.save();
          } else if (
            now >= m.prazo - this.up.cfg.campeonatos.lembreteMinutos * 60000 &&
            now < m.prazo
          )
            for (const uid of m.jogadores)
              await this.up.notify(
                `campeonato:prazo:${r.id}:${m.id}:${m.prazoVersao ?? 0}:${uid}`,
                uid,
                'campeonato',
                `🏆 Confronto **${m.id}**, campeonato **${plain(r.titulo)}**: relate e confirme o resultado até ${stamp(m.prazo)}. Divergências são resolvidas pela equipe.`,
                { record: r.id, expires: m.prazo, details: { confronto: m.id, prazo: m.prazo } },
              );
        }
      }
    if (this.up.enabled('agenda'))
      for (const series of Object.values(this.up.data.series)) {
        if (!series.ativo) continue;
        while (series.proxima < now)
          series.proxima = nextOccurrence(series.proxima, series.frequencia);
        s.save();
        if (series.proxima > now + this.up.cfg.agenda.antecedenciaDias * 86400000) continue;
        if (
          Object.values(s.data.registros).some(
            (r) => r.serie === series.id && r.inicio > now && r.status === 'aberto',
          )
        )
          continue;
        const existing = Object.values(s.data.registros).find(
          (r) => r.serie === series.id && r.inicio === series.proxima,
        );
        if (!existing) {
          const r = s.record('agenda', {
            criador: series.criador,
            titulo: series.titulo,
            descricao: series.descricao,
            inicio: series.proxima,
            fim: series.proxima + series.duracao,
            voz: series.voz,
            palco: series.palco === true,
            presencas: {},
            serie: series.id,
          });
          if (series.nativo) r.nativoPendente = true;
          s.save();
          if (series.nativo)
            try {
              await prepareRecurringNative(s, r);
            } catch (e) {
              s.recordFailure('agenda_recorrente', e);
            }
          await s.publish(r);
        }
        series.proxima = nextOccurrence(series.proxima, series.frequencia);
        s.save();
      }
  }
}
export function nextOccurrence(time, frequency) {
  if (frequency !== 'mensal') return time + (frequency === 'quinzenal' ? 14 : 7) * 86400000;
  const d = new Date(time - 3 * 3600000),
    day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() + 1);
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(day, last));
  return d.getTime() + 3 * 3600000;
}

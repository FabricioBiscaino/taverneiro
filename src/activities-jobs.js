/**
 * Agendamentos de quiz, aniversários, lembretes, eventos e alertas.
 * Configure horários e destinos no painel; preserve os registros que evitam entregas duplicadas.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cardTextVersion } from './card-text.js';
import { updateQuizRanking } from './quiz-ranking.js';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import ffmpegPath from 'ffmpeg-static';
import { PermissionFlagsBits as P } from 'discord.js';
import { isBirthday, brasiliaHour, weekKey, closeQuiz, ensure } from './activities-core.js';
import { createQuiz } from './comando/quiz.js';
import { closePoll } from './comando/votacao.js';
import { openHighlights } from './comando/destaque.js';
import { plain, mention, stamp } from './activities-cards.js';
import { xpDay } from './xp.js';
import { money } from './utils.js';
import { ytCommand } from './music.js';
import { activityFunctionEnabled } from './panel-settings.js';
import { ACTIVITY_CHANNELS } from './activity-channels.js';
import { isCommandEnabled, activityCommandEnabled, activityCommand } from './command-visibility.js';

function spawn(s, key, fn) {
  if (!s.locks.has(key)) s.track(s.lock(key, fn));
}
export async function checkPrices(s) {
  if (!isCommandEnabled(s.config, 'alerta')) return;
  if (s.priceBusy) return;
  s.priceBusy = true;
  s.data.ultimoAlerta = s.now();
  s.save();
  try {
    const apps = [
      ...new Set(
        Object.values(s.data.alertas)
          .filter((a) => a.ativo)
          .map((a) => a.aplicativo),
      ),
    ].slice(0, 50);
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(2, apps.length) }, async () => {
        while (cursor < apps.length && !s.stopped && isCommandEnabled(s.config, 'alerta')) {
          const app = apps[cursor++];
          let game;
          try {
            game = await s.loadGame(app);
            s.data.steamSucesso = s.now();
          } catch (error) {
            s.recordFailure('precos_steam', error);
            continue;
          }
          const price = game.is_free
            ? 0
            : game.price_overview?.currency === 'BRL'
              ? game.price_overview.final
              : null;
          if (!Number.isSafeInteger(price) || price < 0) continue;
          for (const [id, alert] of Object.entries(s.data.alertas))
            if (alert.ativo && alert.aplicativo === app)
              await s.lock('registro:' + id, async () => {
                if (
                  s.data.alertas[id] !== alert ||
                  !alert.ativo ||
                  !isCommandEnabled(s.config, 'alerta')
                )
                  return;
                alert.verificado = s.now();
                alert.ultimoPreco = price;
                if (price > alert.alvo) {
                  if (!alert.armado && alert.recorrente) {
                    alert.armado = true;
                    alert.ciclo++;
                  }
                  s.save();
                  return;
                }
                if (!alert.armado) {
                  s.save();
                  return;
                }
                const result = await s.deliver(
                  `preco:${id}:${alert.ciclo}`,
                  alert.criador,
                  s.view(
                    '🏷️ Alerta de preço da Steam',
                    `**${plain(alert.nome)}**\n\n**Preço encontrado:** ${money(price)}\n**Preço desejado:** até ${money(alert.alvo)}\n**Consultado em:** ${stamp(s.now())}\n\n[Consultar o jogo na Steam](https://store.steampowered.com/app/${app}/)\n\nO preço atingiu a faixa que você escolheu. Confirme o valor e as condições na loja antes de comprar.`,
                  ),
                );
                if (result === 'enviado' || result === 'falhou') {
                  alert.armado = false;
                  alert.estado = result === 'enviado' ? 'avisado' : 'falha na mensagem direta';
                  if (!alert.recorrente || result === 'falhou') alert.ativo = false;
                }
                s.save();
              });
        }
      }),
    );
  } finally {
    s.priceBusy = false;
    s.save();
  }
}
async function birthday(s, id, saved) {
  if (!isCommandEnabled(s.config, 'aniversario')) return;
  const key = `aniversario:${id}:${xpDay(s.now()).slice(0, 4)}`,
    old = s.data.entregas[key];
  if (old?.estado === 'enviado' || old?.estado === 'falhou' || old?.proxima > s.now()) return;
  const guild = s.client.guilds.cache.get(s.config.guildId),
    member = await guild.members.fetch(id).catch((error) => {
      if (error.code !== 10007) throw error;
      return null;
    });
  if (!member || member.user.bot || member.pending || s.data.aniversarios[id] !== saved) return;
  const channel = await s.channel('aniversarios', guild),
    job = (s.data.entregas[key] ??= { estado: 'pendente', tentativas: 0, criado: s.now() });
  if (!isCommandEnabled(s.config, 'aniversario')) return;
  job.tentativas++;
  job.proxima = s.now() + Math.min(3600000, 60000 * 2 ** job.tentativas);
  s.save();
  try {
    const payload = s.view(
      '🎂 Uma celebração na Taverna!',
      `Hoje é dia de celebrar **${plain(member.displayName ?? member.user.username)}**!\nQue sua próxima jornada tenha boas partidas, companhia e muitas conquistas. 🍻${saved.mencionar ? '\n' + mention(id) : ''}`,
    );
    payload.embeds[0].setThumbnail(member.displayAvatarURL({ extension: 'png', size: 128 }));
    await channel.send({
      ...payload,
      allowedMentions: { parse: [], users: saved.mencionar ? [id] : [] },
      nonce: String(BigInt('0x' + createHash('sha256').update(key).digest('hex').slice(0, 15))),
      enforceNonce: true,
    });
    job.estado = 'enviado';
    job.enviado = s.now();
  } catch (error) {
    job.estado = job.tentativas >= 5 ? 'falhou' : 'pendente';
    s.recordFailure('aniversarios', error);
  }
  s.save();
}
export async function activityTick(s) {
  const now = s.now();
  await s.upgrades.tick();
  await s.adventures.tick();
  // Atualiza cards já publicados em lotes pequenos, sem emitir novas mensagens no histórico.
  for (const r of Object.values(s.data.registros)
    .filter(
      (r) =>
        r.mensagem &&
        [
          'grupo',
          'agenda',
          'campeonato',
          'votacao',
          'aventura',
          'destaques',
          'atendimento',
          'playlist',
          'painel_atendimento',
          'instrucoes',
        ].includes(r.tipo) &&
        (r.versaoTexto !== cardTextVersion() || r.atualizarNumeroCanal) &&
        !r.exclusaoPendente &&
        !r.publicacaoExcluida &&
        activityCommandEnabled(s.config, r.tipo) &&
        activityFunctionEnabled(s.config, activityCommand(r.tipo) ?? r.tipo),
    )
    .slice(0, 3)) {
    if (!s.locks.has('visual:' + r.id))
      spawn(s, 'visual:' + r.id, () => s.publish(r, null, { existingOnly: true }));
  }
  spawn(s, 'ranking-quiz', () => updateQuizRanking(s));
  spawn(s, 'resumos-publicos', async () => {
    const achievements = Object.entries(s.data.conquistas)
      .flatMap(([user, list]) =>
        Object.entries(list).map(([tipo, value]) => ({
          user,
          tipo,
          data: value.data,
          modelo: value.modelo,
        })),
      )
      .sort((a, b) => b.data - a.data)
      .slice(0, 10);
    for (const [module, type, fields] of [
      ['conquistas', 'livro', { itens: achievements }],
      ['mentores', 'mentores', { ofertas: Object.values(s.data.mentores).slice(-5) }],
    ]) {
      if (!s.cfg.canais[module]) continue;
      if (!activityFunctionEnabled(s.config, module === 'conquistas' ? 'conquista' : 'mentor'))
        continue;
      const hash = createHash('sha256')
        .update(JSON.stringify([cardTextVersion(), fields]))
        .digest('hex');
      let board = Object.values(s.data.registros).find(
        (r) => r.tipo === type && r.canal === s.cfg.canais[module],
      );
      if (board?.hash === hash && !board.sujo) continue;
      board ??= s.record(type, { criador: s.client.user.id, canal: s.cfg.canais[module] });
      Object.assign(board, fields);
      board.sujo = true;
      s.save();
      await s.publish(board, module);
      board.hash = hash;
      s.save();
    }
  });
  for (const r of Object.values(s.data.registros)) {
    if (!activityCommandEnabled(s.config, r.tipo)) continue;
    if(r.tipo==='aventura' && !s.adventures.enabled())continue;
    if (
      ['quiz', 'votacao', 'destaques'].includes(r.tipo) &&
      r.status === 'aberto' &&
      now >= r.encerra
    )
      spawn(s, 'registro:' + r.id, async () => {
        if (!activityCommandEnabled(s.config, r.tipo)) return;
        if (r.tipo === 'quiz') {
          r.pergunta.explicacao =
            s.config.melhorias?.quiz.explicacoes === false
              ? null
              : (r.pergunta.explicacao ??
                s.questions?.find((q) => q.texto === r.pergunta.texto)?.explicacao ??
                null);
          if (
            closeQuiz(s.data, r, s.now(), {
              conquistas: isCommandEnabled(s.config, 'conquista'),
              estatisticas: s.config.melhorias?.quiz.estatisticas !== false,
            })
          ) {
            r.sujo = true;
            s.save();
            await s.publish(r);
          }
        } else
          await closePoll(s, r, {
            runoff: activityFunctionEnabled(
              s.config,
              r.tipo === 'destaques' ? 'destaque' : 'votacao',
            ),
          });
      });
    else if (r.tipo === 'agenda' && r.status === 'aberto' && now >= r.fim)
      spawn(s, 'registro:' + r.id, async () => {
        r.status = 'concluido';
        r.encerradoEm = s.now();
        r.sujo = true;
        s.save();
        await s.publish(r);
      });
    else if (r.sujo && r.canal && r.status !== 'criando' && r.status !== 'rascunho')
      spawn(s, 'actualizar:' + r.id, () => s.publish(r));
    if (
      r.tipo === 'agenda' &&
      activityFunctionEnabled(s.config, 'agenda') &&
      r.status === 'aberto' &&
      now < r.inicio
    )
      for (const [id, choice] of Object.entries(r.presencas))
        if (choice === 'sim')
          for (const minutes of [60, 15]) {
            const due = r.inicio - minutes * 60000,
              key = `agenda:${r.id}:${id}:${minutes}`;
            if (now >= due && now - due < 10 * 60000 && !s.locks.has('entrega:' + key))
              s.track(
                s.deliver(
                  key,
                  id,
                  s.view(
                    '📅 Sua atividade está chegando',
                    `**${plain(r.titulo)}** começa ${stamp(r.inicio)}.\n${r.voz ? `Sala: <#${r.voz}>\n` : ''}Você confirmou presença. Consulte o cartão da agenda para os detalhes.`,
                  ),
                  r.inicio,
                ),
              );
          }
  }
  for (const reminder of Object.values(s.data.lembretes))
    if (
      activityFunctionEnabled(s.config, 'lembrar') &&
      reminder.estado === 'pendente' &&
      reminder.horario <= now
    )
      spawn(s, 'registro:' + reminder.id, async () => {
        if (reminder.estado !== 'pendente' || !isCommandEnabled(s.config, 'lembrar')) return;
        const result = await s.deliver(
          'lembrete:' + reminder.id,
          reminder.criador,
          s.view(
            '💬 Recado da Taverna',
            `**Seu lembrete**\n${plain(reminder.texto)}\n\n**Horário agendado:** ${stamp(reminder.horario)}.${s.now() - reminder.horario > 120000 ? '\nEntrega retomada após atraso ou período offline.' : ''}`,
          ),
        );
        if (result === 'enviado' || result === 'falhou') {
          reminder.estado = result;
          reminder.concluido = s.now();
          s.save();
        }
      });
  if (
    activityFunctionEnabled(s.config, 'aniversario') &&
    s.cfg.canais.aniversarios &&
    brasiliaHour(now) >= s.cfg.aniversarioHora
  )
    for (const [id, record] of Object.entries(s.data.aniversarios))
      if (isBirthday(record, now)) spawn(s, 'celebrar:' + id, () => birthday(s, id, record));
  if (
    activityFunctionEnabled(s.config, 'quiz') &&
    s.cfg.quiz.ativo &&
    s.cfg.canais.quiz &&
    !Object.values(s.data.registros).some((r) => r.tipo === 'quiz' && r.status === 'aberto') &&
    now - s.data.ultimaRodadaQuiz >= Math.max(10, s.cfg.quiz.intervaloMinutos) * 60000 &&
    !s.locks.has('novo-quiz')
  ) {
    // Registra a tentativa para não repetir uma falha de canal a cada trinta segundos.
    s.data.ultimaRodadaQuiz = now;
    s.save();
    s.track(createQuiz(s));
  }
  if (
    activityFunctionEnabled(s.config, 'alerta') &&
    !s.priceBusy &&
    Object.values(s.data.alertas).some((a) => a.ativo) &&
    now - s.data.ultimoAlerta >= 30 * 60000
  )
    s.track(checkPrices(s));
  const weekday = new Date(`${xpDay(now)}T12:00:00Z`).getUTCDay();
  if (
    activityFunctionEnabled(s.config, 'destaque') &&
    s.cfg.destaquesAutomaticos &&
    s.cfg.canais.destaques &&
    ((weekday === 5 && brasiliaHour(now) >= 18) || weekday === 6 || weekday === 0) &&
    !Object.values(s.data.registros).some(
      (r) => r.tipo === 'destaques' && (r.status === 'aberto' || r.semana === weekKey(now)),
    ) &&
    Object.values(s.data.clipes).filter((c) => c.status === 'aprovado' && c.semana <= weekKey(now))
      .length >= 2 &&
    !s.locks.has('novos-destaques')
  )
    s.track(openHighlights(s, s.client.user.id));
  // Históricos agora seguem o expurgo transacional único de dez dias em data-retention.js.
}
export async function diagnose(s, i) {
  const guild = i.guild,
    me = guild.members.me ?? (await guild.members.fetchMe()),
    channels = await guild.channels.fetch(),
    lines = [];
  for (const [key, bit, purpose] of [
    ['Gerenciar canais', P.ManageChannels, 'preparação e atendimento privado'],
    ['Gerenciar cargos', P.ManageRoles, 'títulos de XP'],
    ['Criar eventos', P.CreateEvents, 'agenda nativa'],
    ['Ver auditoria', P.ViewAuditLog, 'registros administrativos'],
  ])
    lines.push(`${me.permissions.has(bit) ? '✅' : '⚠️'} **${key}** — ${purpose}`);
  for (const module of Object.keys(ACTIVITY_CHANNELS)) {
    const id = s.cfg.canais[module];
    const channel = channels.get(id),
      valid = channel
        ?.permissionsFor(me)
        ?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory]);
    lines.push(
      `${valid ? '✅' : '❌'} **${module}**: ${channel ? `<#${id}>` : 'destino não configurado ou removido'}${valid ? '' : ' — confira Ver canal, Enviar mensagens, Inserir links e Ver histórico'}`,
    );
  }
  const ranking = channels.get(s.config.canais.ranking);
  const rankingReady =
    ranking?.type === 0 &&
    ranking
      .permissionsFor(me)
      ?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.AttachFiles, P.ReadMessageHistory]);
  lines.push(
    `${rankingReady ? '✅' : '❌'} **Quadros XP e quiz:** ${rankingReady ? `<#${ranking.id}> — acesso para publicar imagens` : 'confira o canal do ranking e permita Ver canal, Enviar mensagens, Inserir links, Anexar arquivos e Ver histórico'}`,
  );
  const voice = channels.get(s.config.canais.vozMusica);
  lines.push(
    `${voice?.permissionsFor(me)?.has([P.ViewChannel, P.Connect, P.Speak]) ? '✅' : '❌'} **Mesa do Bardo:** acesso para conectar e falar`,
  );
  let executable;
  try {
    executable = ytCommand().command;
  } catch {}
  lines.push(
    `${ffmpegPath && existsSync(ffmpegPath) ? '✅' : '❌'} **FFmpeg:** ${ffmpegPath && existsSync(ffmpegPath) ? 'disponível' : 'execute atalhos/instalacao/Instalar.cmd'}`,
  );
  lines.push(
    `${executable && existsSync(executable) ? '✅' : '⚠️'} **yt-dlp:** ${executable && existsSync(executable) ? 'encontrado' : 'confira atalhos/diagnostico/Diagnostico.cmd na hospedagem'}`,
  );
  lines.push(
    `${s.services.music.sessions?.has(guild.id) ? '🎶' : '✅'} **Música:** ${s.services.music.sessions?.has(guild.id) ? 'sessão ativa' : 'sem sessão de voz ativa'}`,
  );
  try {
    const game = await s.loadGame('105600');
    ensure(game.name, 'Fonte sem resposta');
    lines.push('✅ **Fonte Steam BR:** respondeu à consulta de teste');
  } catch {
    lines.push('⚠️ **Fonte Steam BR:** não respondeu; tente novamente mais tarde');
  }
  lines.push(
    `💾 **XP:** ${Object.keys(s.services.xp?.engine.store.data.membros ?? {}).length} membros com progresso salvo`,
  );
  lines.push(
    `🛎️ **Equipe dos atendimentos:** ${s.cfg.cargosEquipe.length ? s.cfg.cargosEquipe.map((id) => `<@&${id}>`).join(', ') : 'defina com /taverna equipe'}`,
  );
  if (s.services.mesas)
    lines.push(
      `🍻 **Mesas temporárias:** ${s.services.mesas.enabled() ? 'ativas' : 'pausadas'} • ${s.services.mesas.settings.apagarAposSegundos} segundo(s) para apagar salas vazias • ${Object.keys(s.services.mesas.rooms).length} sala(s) registradas${me.permissions.has(P.MoveMembers) ? '' : ' • falta Mover membros ao Taverneiro'}`,
    );
  const failures = (s.data.ultimasFalhas ?? [])
    .slice(-5)
    .map((f) => `${stamp(f.data)} • ${plain(f.modulo)} • código ${plain(f.codigo)}`)
    .join('\n');
  return s.view(
    '🛠️ Saúde do Taverneiro',
    `**Tempo de resposta:** ${s.client.ws?.ping ?? '?'} ms\n\n**Verificação das funções**\n${lines.join('\n')}\n\n**Ocorrências recentes**\n${failures || 'Nenhuma falha recente registrada.'}\n\nAs orientações indicam o que conferir em cada função. Credenciais, relatos de atendimento e lembretes pessoais não são exibidos neste diagnóstico.`,
  );
}

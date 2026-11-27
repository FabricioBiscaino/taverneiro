import { recordQuizStatistics } from './quiz-learning.js';
/**
 * Regras, validações e dados iniciais dos módulos de participação.
 * Preferências dos módulos ficam no painel; preserve as validações de dados e autoria.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { randomInt } from 'node:crypto';
import { UserError } from './utils.js';
import { xpDay } from './xp.js';

export const ACTIVITY_DEFAULTS = {
  ativo: true,
  canais: {},
  cargosEquipe: [],
  quiz: {
    ativo: true,
    intervaloMinutos: 360,
    duracaoSegundos: 120,
    rankingAutomatico: true,
    rankingIntervaloMinutos: 5,
    dificuldade: 'medio',
  },
  destaquesAutomaticos: true,
  aniversarioHora: 10,
};
export const newActivityData = () => ({
  versao: 1,
  sequencia: 0,
  sequenciasFuncoes: {},
  versaoCodigos: 0,
  registros: {},
  perfis: {},
  conquistas: {},
  aniversarios: {},
  lembretes: {},
  alertas: {},
  playlists: {},
  mentores: {},
  pedidosMentoria: {},
  clipes: {},
  quizPontos: {},
  quizCartoes: {},
  entregas: {},
  ultimaRodadaQuiz: 0,
  ultimoAlerta: 0,
});
export const nextId = (data) => String(++data.sequencia);
export const keyFor = (value) =>
  String(value).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().trim();
export function ensure(condition, message) {
  if (!condition) throw new UserError(message);
}
export function integer(value, min, max, label = 'Valor') {
  ensure(
    Number.isSafeInteger(value) && value >= min && value <= max,
    `${label}: use um número de ${min} a ${max}.`,
  );
  return value;
}
export function short(value, min = 1, max = 200) {
  const result = String(value ?? '').trim();
  ensure(
    result.length >= min && result.length <= max,
    `Preencha um texto de ${min} a ${max} caracteres.`,
  );
  return result;
}
export function shuffled(items, random = randomInt) {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = random(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}
export function rollDice(input, random = randomInt) {
  const match = /^([1-9]\d?)d([1-9]\d{0,3})([+-]\d{1,5})?$/i.exec(String(input).replace(/\s/g, ''));
  ensure(match, 'Use uma rolagem como 2d20 ou 1d20+5.');
  const quantidade = integer(Number(match[1]), 1, 50, 'Quantidade de dados'),
    faces = integer(Number(match[2]), 2, 1000, 'Faces');
  const modificador = Number(match[3] ?? 0),
    resultados = Array.from({ length: quantidade }, () => random(faces) + 1);
  return {
    quantidade,
    faces,
    modificador,
    resultados,
    total: resultados.reduce((a, b) => a + b, modificador),
  };
}
export function splitTeams(players, count, balanced = false, random = randomInt) {
  integer(count, 2, 8, 'Quantidade de equipes');
  ensure(
    players.length >= count && players.length <= 64,
    'Use de 2 a 64 participantes, com pelo menos uma pessoa por equipe.',
  );
  const sorted = shuffled(players, random);
  if (balanced) sorted.sort((a, b) => b.habilidade - a.habilidade);
  const teams = Array.from({ length: count }, (_, i) => ({
    pessoas: [],
    soma: 0,
    limite: Math.floor(players.length / count) + (i < players.length % count ? 1 : 0),
  }));
  for (const person of sorted) {
    const available = teams.filter((t) => t.pessoas.length < t.limite);
    const target = balanced
      ? available.sort((a, b) => a.soma - b.soma || a.pessoas.length - b.pessoas.length)[0]
      : available.sort((a, b) => a.pessoas.length - b.pessoas.length)[0];
    target.pessoas.push(person);
    target.soma += person.habilidade;
  }
  return teams;
}
export function durationMs(input) {
  const match = /^(\d{1,4})\s*(m|min|h|d)$/i.exec(String(input).trim());
  ensure(match, 'Use um tempo como 30m, 2h ou 1d.');
  const ms =
    Number(match[1]) * { m: 60000, min: 60000, h: 3600000, d: 86400000 }[match[2].toLowerCase()];
  ensure(ms >= 60000 && ms <= 365 * 86400000, 'O prazo deve ficar entre 1 minuto e 365 dias.');
  return ms;
}
const localParts = (now) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Sao_Paulo',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    })
      .formatToParts(new Date(now))
      .map((p) => [p.type, p.value]),
  );
export const brasiliaHour = (now) => Number(localParts(now).hour);
export function parseBrasilia(input, now = Date.now()) {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(input);
  ensure(m, 'Use data e hora de Brasília no formato AAAA-MM-DD HH:MM.');
  const wall = Date.UTC(...[+m[1], +m[2] - 1, +m[3], +m[4], +m[5]]);
  let time = wall + 3 * 3600000;
  for (let attempt = 0; attempt < 3; attempt++) {
    const p = localParts(time),
      observed = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute);
    if (observed === wall) break;
    time += wall - observed;
  }
  const p = localParts(time);
  ensure(
    `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}` === input,
    'Essa data ou hora não existe. Confira o calendário.',
  );
  ensure(
    time > now + 60000 && time <= now + 365 * 86400000,
    'Escolha um horário entre um minuto e 365 dias no futuro.',
  );
  return time;
}
export function weekKey(now) {
  const day = new Date(`${xpDay(now)}T12:00:00Z`),
    weekday = day.getUTCDay();
  day.setUTCDate(day.getUTCDate() - ((weekday + 6) % 7));
  return day.toISOString().slice(0, 10);
}
export function validBirthday(day, month) {
  integer(month, 1, 12, 'Mês');
  integer(day, 1, 31, 'Dia');
  const date = new Date(Date.UTC(2000, month - 1, day));
  ensure(
    date.getUTCMonth() === month - 1 && date.getUTCDate() === day,
    'Esse dia não existe no mês escolhido.',
  );
  return { dia: day, mes: month };
}
export function isBirthday(record, now) {
  const [year, month, day] = xpDay(now).split('-').map(Number),
    leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  return (
    (record.dia === day && record.mes === month) ||
    (record.dia === 29 && record.mes === 2 && !leap && month === 3 && day === 1)
  );
}
export function roster(record, id, action, { promote = true } = {}) {
  ensure(record.status === 'aberto', 'As inscrições deste cartão estão encerradas.');
  if (action === 'entrar') {
    if (record.inscritos.includes(id) || record.espera.includes(id))
      return 'Você já está na lista.';
    if (record.inscritos.length < record.capacidade) {
      record.inscritos.push(id);
      return 'Sua vaga está confirmada.';
    }
    ensure(record.espera.length < 100, 'A lista de espera chegou ao limite.');
    record.espera.push(id);
    return 'Você entrou na lista de espera.';
  }
  ensure(action === 'sair', 'Ação de inscrição inválida.');
  const index = record.inscritos.indexOf(id);
  record.espera = record.espera.filter((user) => user !== id);
  if (index >= 0) {
    record.inscritos.splice(index, 1);
    if (promote && record.espera.length) record.inscritos.push(record.espera.shift());
  }
  return (
    'Sua inscrição foi retirada.' +
    (promote
      ? ' A primeira pessoa da espera assume uma vaga disponível.'
      : ' O prazo de novas inscrições terminou.')
  );
}
function nextRound(record) {
  const current = record.rodadas.at(-1);
  if (!current.every((m) => m.vencedor)) return;
  const winners = current.map((m) => m.vencedor);
  if (winners.length === 1) {
    record.status = 'concluido';
    record.vencedor = winners[0];
    return;
  }
  const number = record.rodadas.length + 1;
  record.rodadas.push(
    Array.from({ length: winners.length / 2 }, (_, n) => ({
      id: `R${number}M${n + 1}`,
      jogadores: winners.slice(n * 2, n * 2 + 2),
      vencedor: null,
      relato: null,
    })),
  );
}
export function beginTournament(record, random = randomInt) {
  ensure(record.status === 'aberto', 'Este campeonato já começou ou foi encerrado.');
  ensure(record.inscritos.length >= 2, 'São necessários pelo menos dois participantes.');
  const players = shuffled(record.inscritos, random),
    size = 2 ** Math.ceil(Math.log2(players.length));
  const byeCount = size - players.length,
    matches = [];
  let index = 0;
  for (let n = 0; n < size / 2; n++) {
    const a = players[index++],
      b = n < byeCount ? null : players[index++];
    matches.push({
      id: `R1M${n + 1}`,
      jogadores: [a, b].filter(Boolean),
      vencedor: b ? null : a,
      relato: null,
    });
  }
  record.rodadas = [matches];
  record.status = 'andamento';
  nextRound(record);
}
export function reportMatch(record, matchId, winner, actor, staff = false, score = '') {
  ensure(record.status === 'andamento', 'O campeonato não está em andamento.');
  const match = record.rodadas.at(-1).find((m) => m.id.toUpperCase() === matchId.toUpperCase());
  ensure(match && !match.vencedor, 'Confronto não encontrado nesta rodada ou já confirmado.');
  ensure(match.jogadores.includes(winner), 'O vencedor precisa estar neste confronto.');
  ensure(
    staff || match.jogadores.includes(actor),
    'Somente os adversários ou um organizador podem confirmar o resultado.',
  );
  if (staff) {
    match.disputa = false;
    match.vencedor = winner;
    match.placar = score;
  } else {
    if (match.disputa || (match.relato && match.relato.vencedor !== winner)) {
      match.disputa = true;
      match.relatos ??= [];
      match.relatos.push({ ator: actor, vencedor: winner, placar: score });
      match.relatos = match.relatos.slice(-10);
      return false;
    }
    if (!match.relato || match.relato.vencedor !== winner)
      match.relato = { vencedor: winner, confirmacoes: [], placar: score };
    if (!match.relato.confirmacoes.includes(actor)) match.relato.confirmacoes.push(actor);
    if (match.jogadores.every((id) => match.relato.confirmacoes.includes(id))) {
      match.vencedor = winner;
      match.placar = match.relato.placar;
    }
  }
  nextRound(record);
  return !!match.vencedor;
}
export function castVote(record, user, choice, now = Date.now()) {
  ensure(record.status === 'aberto' && now < record.encerra, 'A votação já foi encerrada.');
  ensure(
    record.opcoes.some((o) => o.id === choice),
    'Essa opção não pertence à votação.',
  );
  record.votos[user] = choice;
}
export function voteResult(record) {
  const counts = record.opcoes.map((option) => ({
    ...option,
    votos: Object.values(record.votos).filter((v) => v === option.id).length,
  }));
  const max = Math.max(...counts.map((c) => c.votos), 0);
  return { contagens: counts, vencedores: max ? counts.filter((c) => c.votos === max) : [] };
}
export const ACHIEVEMENTS = {
  primeiro_grupo: {
    nome: 'Companhia para a Jornada',
    emoji: '⚔️',
    descricao: 'Confirmou uma vaga em um grupo.',
  },
  primeiro_evento: {
    nome: 'Presença na Taverna',
    emoji: '📅',
    descricao: 'Confirmou presença em uma atividade da agenda.',
  },
  primeiro_quiz: {
    nome: 'Ouvido de Bardo',
    emoji: '🧩',
    descricao: 'Acertou um Desafio do Bardo.',
  },
  campeao: {
    nome: 'Campeão da Taverna',
    emoji: '🏆',
    descricao: 'Venceu um campeonato com resultado confirmado.',
  },
  mentor: {
    nome: 'Mão Amiga',
    emoji: '🤝',
    descricao: 'Recebeu a confirmação de uma mentoria concluída.',
  },
  ajudante: {
    nome: 'Aliado da Comunidade',
    emoji: '🛡️',
    descricao: 'Ajuda reconhecida pela equipe.',
  },
  destaque: {
    nome: 'Estrela da Semana',
    emoji: '🌟',
    descricao: 'Venceu uma votação de destaques.',
  },
};
export function grantAchievement(data, user, type, now = Date.now(), by = 'automatico') {
  ensure(ACHIEVEMENTS[type], 'Conquista desconhecida.');
  const list = (data.conquistas[user] ??= {});
  if (list[type]) return false;
  list[type] = { data: now, por: by };
  return true;
}
export function answerQuiz(record, user, choice, now = Date.now()) {
  ensure(record.status === 'aberto' && now < record.encerra, 'O prazo desta pergunta terminou.');
  ensure(!Object.hasOwn(record.respostas, user), 'Você já respondeu esta pergunta.');
  integer(Number(choice), 0, record.pergunta.alternativas.length - 1, 'Alternativa');
  record.respostas[user] = Number(choice);
}
export function closeQuiz(
  data,
  record,
  now = Date.now(),
  { conquistas = true, estatisticas = true } = {},
) {
  if (record.status !== 'aberto') return false;
  record.status = 'concluido';
  record.encerradoEm = now;
  if (estatisticas) recordQuizStatistics(data, record, now);
  const scores = (data.quizPontos[record.mes] ??= {});
  for (const [user, choice] of Object.entries(record.respostas))
    if (choice === record.pergunta.correta) {
      scores[user] = (scores[user] ?? 0) + 10;
      if (conquistas) grantAchievement(data, user, 'primeiro_quiz', now);
    }
  for (const month of Object.keys(data.quizPontos).sort().slice(0, -12))
    delete data.quizPontos[month];
  return true;
}

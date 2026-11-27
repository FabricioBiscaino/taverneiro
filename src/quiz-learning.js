/** Histórico agregado do quiz, independente da retenção das perguntas e do XP. */
import { QUIZ_CATEGORIES } from './upgrade-settings.js';
export function recordQuizStatistics(data, record, now) {
  if (record.estatisticasRegistradas) return;
  const stats = (data.quizEstatisticas ??= {});
  data.quizEstatisticasDesde ??= now;
  for (const [id, answer] of Object.entries(record.respostas)) {
    const s = (stats[id] ??= {
      respondidas: 0,
      acertos: 0,
      sequencia: 0,
      melhorSequencia: 0,
      categorias: {},
    });
    const category = record.pergunta.categoria ?? 'geral';
    const c = (s.categorias[category] ??= { respondidas: 0, acertos: 0 });
    const correct = answer === record.pergunta.correta;
    s.respondidas++;
    c.respondidas++;
    if (correct) {
      s.acertos++;
      c.acertos++;
      s.sequencia++;
    } else s.sequencia = 0;
    s.melhorSequencia = Math.max(s.melhorSequencia, s.sequencia);
    s.atualizado = now;
  }
  record.estatisticasRegistradas = true;
}
export function quizProfileText(data, user, month) {
  const s = data.quizEstatisticas?.[user];
  if (!s?.respondidas)
    return 'Você ainda não tem respostas contabilizadas nas estatísticas. Participe de uma rodada e aguarde seu encerramento. O histórico detalhado começa nesta atualização.';
  const categories = Object.entries(s.categorias).sort(
    (a, b) => b[1].respondidas - a[1].respondidas || a[0].localeCompare(b[0]),
  );
  return `**Perguntas respondidas:** ${s.respondidas}\n**Acertos:** ${s.acertos}\n**Aproveitamento:** ${Math.round((s.acertos / s.respondidas) * 100)}%\n**Pontos na temporada atual:** ${data.quizPontos?.[month]?.[user] ?? 0}\n**Melhor sequência de acertos:** ${s.melhorSequencia}\n**Categoria mais jogada:** ${QUIZ_CATEGORIES[categories[0]?.[0]] ?? categories[0]?.[0] ?? 'Geral'}\n\n**Por categoria**\n${categories.map(([id, c]) => `${QUIZ_CATEGORIES[id] ?? id}: ${c.acertos}/${c.respondidas} acertos`).join('\n')}\n\nEstatísticas agregadas registradas a partir desta atualização; rodadas anteriores não são reconstruídas. Pontos do quiz são independentes do XP.`;
}

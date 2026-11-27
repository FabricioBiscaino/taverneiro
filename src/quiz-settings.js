/**
 * Dificuldades e escolha de perguntas sem repetição recente.
 * Selecione a dificuldade no painel; perguntas ficam em assets/quiz-perguntas.json.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { QUIZ_CATEGORIES } from './upgrade-settings.js';
import { randomInt } from 'node:crypto';
import { ensure } from './activities-core.js';

// A lista deve corresponder às dificuldades das perguntas em assets/quiz-perguntas.json.
export const QUIZ_DIFFICULTIES = Object.freeze({
  facil: 'Fácil',
  medio: 'Médio',
  dificil: 'Difícil',
  misto: 'Misto — todas as dificuldades',
});
export const questionDifficulty = (question) => question.dificuldade ?? 'medio';
export function selectQuizQuestion(
  questions,
  history,
  difficulty = 'medio',
  random = randomInt,
  categories = [],
) {
  ensure(
    Object.hasOwn(QUIZ_DIFFICULTIES, difficulty),
    'Escolha uma dificuldade válida no painel do Taverneiro.',
  );
  ensure(
    Array.isArray(categories) && categories.every((c) => Object.hasOwn(QUIZ_CATEGORIES, c)),
    'Categoria de quiz inválida.',
  );
  const pool = questions
    .map((_, index) => index)
    .filter(
      (index) =>
        (difficulty === 'misto' || questionDifficulty(questions[index]) === difficulty) &&
        (!categories.length || categories.includes(questions[index].categoria ?? 'geral')),
    );
  ensure(
    pool.length,
    'Não há perguntas para essa combinação de categoria e dificuldade. Escolha outras opções no painel.',
  );
  const window = Math.min(20, pool.length - 1),
    recent = window ? history.slice(-window) : [];
  const choices = pool.filter((index) => !recent.includes(index));
  const available = choices.length ? choices : pool;
  return available[random(available.length)];
}

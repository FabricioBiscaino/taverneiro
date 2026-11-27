/** Metas pessoais são preferências; nunca concedem XP nem alteram a curva de níveis. */
import { XP_ROLES, levelFor } from './xp.js';
const n = (value) => Math.max(0, Math.floor(value)).toLocaleString('pt-BR');
export function xpGoalSummary(total, goal = 0) {
  const level = levelFor(total),
    next = XP_ROLES.find((r) => r.nivel > level);
  const lines = [
    next
      ? `Próximo título: ${next.nome} • nível ${next.nivel} • faltam ${n(100 * next.nivel ** 2 - total)} XP`
      : 'Você alcançou o último título da Taverna. Seu XP continua acumulando.',
  ];
  if (goal > 0) {
    const target = 100 * goal ** 2;
    lines.push(
      total >= target
        ? `Meta pessoal: nível ${goal} alcançado!`
        : `Meta pessoal: nível ${goal} • faltam ${n(target - total)} XP • ${Math.min(100, Math.floor((total / target) * 100))}% do total necessário`,
    );
  } else lines.push('Defina uma meta pessoal com /nivel meta:30. Use meta:0 para removê-la.');
  lines.push(
    'Ganhe XP com mensagens válidas e voz com companhia, conforme os filtros e limites do painel.',
  );
  return { lines, nextTitle: next ?? null, personalLevel: goal };
}

/** Bônus e recibo na mesma gravação do XP: repetir confirmação não duplica pontos. */
import { xpDay, xpMonth, xpOptions } from './xp.js';
export function grantEventBonus(engine, event, user, amount, limits, now, name = 'Aventureiro') {
  if (
    !xpOptions(engine.config()).ativo ||
    !Number.isSafeInteger(amount) ||
    amount < 1 ||
    amount > limits.maximoEvento
  )
    return 0;
  const data = engine.store.data;
  if (data.mes && xpMonth(now) < data.mes) return 0;
  const snapshot = structuredClone(data);
  const receipts = (data.bonusEventos ??= {}),
    key = event + ':' + user;
  if (Object.hasOwn(receipts, key)) return 0;
  try {
    engine.rollover(now);
    const m = (data.membros[user] ??= { total: 0, mensal: 0, totalEm: 0, mensalEm: 0 });
    const day = xpDay(now);
    if (m.bonusDia !== day) {
      m.bonusDia = day;
      m.bonusDiario = 0;
    }
    const points = Math.max(
      0,
      Math.min(amount, limits.limiteDiario - (m.bonusDiario ?? 0), 1e12 - m.total),
    );
    // Limite diário atingido não consome a confirmação; repetir outro dia exige nova revisão da equipe.
    if (!points) {
      engine.store.save();
      return 0;
    }
    m.total += points;
    m.mensal += points;
    m.totalEm = now;
    m.mensalEm = now;
    m.bonusDiario += points;
    m.nome = String(name)
      .replace(/[\p{C}]/gu, '')
      .slice(0, 64);
    m.ativo = true;
    receipts[key] = { data: now, pontos: points, evento: event, usuario: user };
    engine.store.save();
    return points;
  } catch (error) {
    for (const k of Object.keys(data)) delete data[k];
    Object.assign(data, snapshot);
    throw error;
  }
}

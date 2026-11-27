/** Histórico administrativo limitado. Nunca recebe valores de credenciais ou conteúdo de tickets. */
import { PANEL_FIELDS } from './panel-settings.js';
export function configChanges(before, after, values) {
  const get = (o, p) => p.split('.').reduce((v, k) => v?.[k], o),
    result = [];
  for (const key of Object.keys(values))
    if (JSON.stringify(get(before, key)) !== JSON.stringify(get(after, key))) {
      const field = PANEL_FIELDS.find((f) => f.path === key);
      if (!field) continue;
      result.push({
        campo: key,
        nome: field.label,
        antes: get(before, key) ?? null,
        depois: get(after, key) ?? null,
      });
    }
  return result;
}
export function appendPanelHistory(database, user, action, changes = []) {
  const store = database.store('painel_historico', { sequencia: 0, eventos: [] });
  const compact = (value) =>
    JSON.stringify(value ?? null).length > 1800
      ? 'Valor extenso alterado (conteúdo omitido do histórico)'
      : value;
  const safe = changes
    .slice(0, 250)
    .map((r) => ({
      campo: String(r.campo).slice(0, 160),
      nome: String(r.nome ?? r.campo).slice(0, 160),
      antes: compact(r.antes),
      depois: compact(r.depois),
    }));
  store.data.eventos.unshift({
    id: ++store.data.sequencia,
    quando: Date.now(),
    admin: String(user).slice(0, 25),
    acao: action,
    mudancas: safe,
  });
  store.data.eventos = store.data.eventos.slice(0, 200);
  store.save();
}

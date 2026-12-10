import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
function contains(previous, current) {
  if (Array.isArray(previous))
    return (
      Array.isArray(current) && previous.every((v) => current.some((item) => contains(v, item)))
    );
  if (previous && typeof previous === 'object')
    return (
      current &&
      typeof current === 'object' &&
      Object.entries(previous).every(
        ([key, v]) => Object.hasOwn(current, key) && contains(v, current[key]),
      )
    );
  return isDeepStrictEqual(previous, current);
}
export function preserveStores(snapshot, current) {
  const before = new DatabaseSync(snapshot, { readOnly: true }),
    after = new DatabaseSync(current, { readOnly: true });
  try {
    if (Object.values(after.prepare('PRAGMA quick_check').get())[0] !== 'ok')
      throw Error('Banco não íntegro.');
    for (const row of before.prepare('SELECT name,value FROM stores').iterate()) {
      if (['atualizador', 'saude_painel', 'operacao_discloud'].includes(row.name)) continue;
      const value = after.prepare('SELECT value FROM stores WHERE name=?').get(row.name);
      if (!value || !contains(JSON.parse(row.value), JSON.parse(value.value)))
        throw Error('Dados anteriores não preservados.');
    }
    for (const { name } of before
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT IN ('stores','metadata','secrets') AND name NOT LIKE 'sqlite_%'",
      )
      .all()) {
      if (!/^[a-z_]+$/.test(name)) throw Error('Tabela inválida.');
      const columns = before
        .prepare('PRAGMA table_info(' + name + ')')
        .all()
        .map((c) => c.name);
      if (columns.some((c) => !/^[a-z_]+$/.test(c))) throw Error('Coluna inválida.');
      const query =
        'SELECT ' + columns.join(',') + ' FROM ' + name + ' ORDER BY ' + columns.join(',');
      if (!isDeepStrictEqual(before.prepare(query).all(), after.prepare(query).all()))
        throw Error('Mídias ou vínculos anteriores não preservados.');
    }
  } finally {
    before.close();
    after.close();
  }
}

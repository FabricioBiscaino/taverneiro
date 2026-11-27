/**
 * Compatibilidade com dados legados e controle de ofertas já enviadas.
 * Não apague as referências de envio para forçar consultas: isso repetiria anúncios.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { resolve, dirname } from 'node:path';

export class Store {
  constructor(path, defaults) {
    this.path = resolve(path);
    mkdirSync(dirname(this.path), { recursive: true });
    this.data = existsSync(this.path)
      ? JSON.parse(readFileSync(this.path, 'utf8').replace(/^\uFEFF/, ''))
      : structuredClone(defaults);
  }
  save() {
    writeFileSync(`${this.path}.tmp`, JSON.stringify(this.data, null, 2), { mode: 0o600 });
    renameSync(`${this.path}.tmp`, this.path);
  }
}

export function recordCase(store, item) {
  const cases = (store.data.casos ??= []);
  const entry = {
    numero: (store.data.ultimoCaso ?? 0) + 1,
    data: new Date().toISOString(),
    ...item,
  };
  store.data.ultimoCaso = entry.numero;
  cases.push(entry);
  if (cases.length > 1000) cases.splice(0, cases.length - 1000);
  store.save();
  return entry;
}

export function unposted(items, seen, now = Date.now()) {
  return items.filter((item) => !seen[item.key] || now - seen[item.key] > 30 * 86400000);
}

export function markPosted(store, key, now = Date.now()) {
  const seen = (store.data.ofertasEnviadas ??= {});
  seen[key] = now;
  for (const [k, date] of Object.entries(seen)) if (now - date > 30 * 86400000) delete seen[k];
  const keys = Object.keys(seen);
  for (const k of keys.slice(0, Math.max(0, keys.length - 5000))) delete seen[k];
  store.save();
}

/** Backups do próprio diretório, sem upload, caminhos arbitrários ou substituição do cofre. */
import {
  readdirSync,
  lstatSync,
  realpathSync,
  readFileSync,
  openSync,
  readSync,
  closeSync,
  copyFileSync,
  unlinkSync,
} from 'node:fs';
import { resolve, dirname } from 'node:path';
import { validatePresentation } from './message-templates.js';
import { validateAvatar } from './panel-avatar.js';
import { createHash, randomBytes } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { appendPanelHistory } from './panel-history.js';
function digestFile(path) {
  const hash = createHash('sha256'),
    fd = openSync(path, 'r'),
    buffer = Buffer.alloc(1024 * 1024);
  try {
    let read;
    while ((read = readSync(fd, buffer, 0, buffer.length, null)))
      hash.update(buffer.subarray(0, read));
    return hash.digest('hex');
  } finally {
    closeSync(fd);
  }
}
const pattern = /^taverna-\d{4}-\d{2}-\d{2}(?:-\d{13})?\.sqlite$/;
export function listPanelBackups(runtime) {
  const directory = resolve(runtime.dataDir, 'backups');
  let names;
  try {
    if (dirname(realpathSync(directory)) !== realpathSync(runtime.dataDir)) return [];
    names = readdirSync(directory);
  } catch {
    return [];
  }
  return names
    .filter((n) => pattern.test(n))
    .flatMap((nome) => {
      const path = resolve(directory, nome),
        s = lstatSync(path);
      return s.isFile() &&
        !s.isSymbolicLink() &&
        dirname(realpathSync(path)) === realpathSync(directory)
        ? [{ nome, bytes: s.size, quando: s.mtimeMs }]
        : [];
    })
    .sort((a, b) => b.quando - a.quando)
    .slice(0, 30);
}
export function inspectPanelBackup(runtime, name, guildId) {
  if (typeof name !== 'string' || !listPanelBackups(runtime).some((b) => b.nome === name))
    throw Error('Escolha um backup listado pelo painel.');
  const path = resolve(runtime.dataDir, 'backups', name),
    hash = digestFile(path);
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (Object.values(db.prepare('PRAGMA integrity_check').get())[0] !== 'ok')
      throw Error('Confira o backup: arquivo inválido.');
    for (const table of ['stores', 'secrets', 'metadata'])
      if (!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))
        throw Error('Confira o backup: formato incompatível.');
    const rows = db
      .prepare('SELECT name,value FROM stores')
      .all()
      .map((r) => ({ ...r, data: JSON.parse(r.value) }));
    if (rows.find((r) => r.name === 'config')?.data.guildId !== guildId)
      throw Error('Confira o backup: pertence a outra comunidade.');
    const backupApplication = rows.find((r) => r.name === 'runtime')?.data.applicationId;
    if (
      backupApplication &&
      runtime.settings?.data.applicationId &&
      backupApplication !== runtime.settings.data.applicationId
    )
      throw Error('Confira o backup: pertence a outra aplicação do Discord.');
    const selected = rows.filter(
      (r) => !['runtime', 'painel_historico', 'saude_painel'].includes(r.name),
    );
    if (selected.some((r) => !/^[a-zA-Z0-9_]{1,80}$/.test(r.name)))
      throw Error('Confira o backup: registro incompatível.');
    return { nome: name, hash, stores: selected.map((r) => r.name), rows: selected };
  } finally {
    db.close();
  }
}
// Esquemas próprios; nunca executa CREATE/TRIGGER/SQL extraído do arquivo de backup.
const tables = {
  audit_message_cache:
    'guild TEXT NOT NULL,message TEXT NOT NULL,channel TEXT NOT NULL,snapshot TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(guild,message)',
  audit_message_media:
    'guild TEXT NOT NULL,message TEXT NOT NULL,attachment TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(guild,message,attachment),FOREIGN KEY(guild,message) REFERENCES audit_message_cache(guild,message) ON DELETE CASCADE',
  highlight_media:
    'guild TEXT NOT NULL,clip TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,hash TEXT NOT NULL,bytes BLOB NOT NULL,PRIMARY KEY(guild,clip)',
  activity_publications:
    'guild TEXT NOT NULL,board TEXT NOT NULL,playlist TEXT NOT NULL,owner TEXT NOT NULL,channel TEXT NOT NULL,message TEXT NOT NULL,bot TEXT NOT NULL,PRIMARY KEY(guild,board),UNIQUE(guild,channel,message)',
};
export async function restorePanelBackup(runtime, data, guildId, admin, controller) {
  if (data.confirmacao !== 'RESTAURAR') throw Error('Confira a confirmação: digite RESTAURAR.');
  const snapshot = inspectPanelBackup(runtime, data.nome, guildId);
  if (snapshot.hash !== data.hash)
    throw Error('Confira o backup: arquivo mudou. Atualize a prévia.');
  const appearance = snapshot.rows.find((r) => r.name === 'apresentacao');
  if (appearance) {
    const p = validatePresentation(appearance.data);
    await validateAvatar(p.identidade.avatar);
  }
  const copy = resolve(
    runtime.dataDir,
    'backups',
    'painel-restauracao-' + randomBytes(12).toString('hex') + '.tmp',
  );
  copyFileSync(resolve(runtime.dataDir, 'backups', snapshot.nome), copy);
  let source;
  try {
    if (digestFile(copy) !== snapshot.hash)
      throw Error('Confira o backup: arquivo mudou durante a leitura.');
    source = new DatabaseSync(copy, { readOnly: true });
    await controller.stop();
    if (controller.status().executando) throw Error('Pare o bot antes de restaurar o backup.');
    const safeguard = await runtime.database.backup(resolve(runtime.dataDir, 'backups'), {
      force: true,
    });
    const db = runtime.database.db;
    // Criação segura das tabelas ausentes usa exclusivamente os esquemas acima.
    for (const [table, schema] of Object.entries(tables))
      db.exec('CREATE TABLE IF NOT EXISTS ' + table + ' (' + schema + ')');
    db.exec('BEGIN IMMEDIATE');
    try {
      const restoredRevision =
        Number(db.prepare('SELECT MAX(revision) AS revision FROM stores').get().revision ?? 0) + 1;
      for (const row of db.prepare('SELECT name FROM stores').all())
        if (!['runtime', 'painel_historico', 'saude_painel'].includes(row.name))
          db.prepare('DELETE FROM stores WHERE name=?').run(row.name);
      for (const row of snapshot.rows)
        db.prepare('INSERT INTO stores(name,value,revision,updated) VALUES(?,?,?,?)').run(
          row.name,
          row.value,
          restoredRevision,
          Date.now(),
        );
      for (const table of [
        'audit_message_media',
        'audit_message_cache',
        'highlight_media',
        'activity_publications',
      ])
        db.exec('DELETE FROM ' + table);
      for (const table of Object.keys(tables))
        if (
          source.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table)
        ) {
          const columns = db
              .prepare('PRAGMA table_info(' + table + ')')
              .all()
              .map((c) => c.name),
            sourceColumns = source
              .prepare('PRAGMA table_info(' + table + ')')
              .all()
              .map((c) => c.name);
          if (JSON.stringify(columns) !== JSON.stringify(sourceColumns))
            throw Error('Confira o backup: esquema de mídia incompatível.');
          const insert = db.prepare(
            'INSERT INTO ' +
              table +
              '(' +
              columns.join(',') +
              ') VALUES(' +
              columns.map(() => '?').join(',') +
              ')',
          );
          for (const row of source
            .prepare('SELECT ' + columns.join(',') + ' FROM ' + table)
            .iterate())
            insert.run(...columns.map((c) => row[c]));
        }
      appendPanelHistory(runtime.database, admin, 'Backup restaurado', [
        { campo: 'backup', nome: 'Backup selecionado', antes: null, depois: data.nome },
      ]);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    }
    return {
      mensagem:
        'Backup restaurado. Credenciais e instalação foram mantidas. O bot continua parado; confira a configuração antes de iniciar. Canais e mensagens do Discord não são revertidos.',
      copiaAnterior: safeguard.split(/[\\/]/).at(-1),
    };
  } finally {
    source?.close();
    unlinkSync(copy);
  }
}

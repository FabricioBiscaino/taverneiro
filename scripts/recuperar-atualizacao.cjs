'use strict';
/** Recuperação manual independente de node_modules. Use apenas após parar bot e painel. */
const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process');
try {
  const root = path.resolve(__dirname, '..');
  let locator = {};
  const file = path.join(root, 'runtime.json');
  if (fs.existsSync(file))
    locator = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
  const data = path.resolve(root, process.env.DATA_DIR || locator.dataDir || './data'),
    pointer = JSON.parse(fs.readFileSync(path.join(data, 'ultima-atualizacao.json'), 'utf8'));
  if (!/^[a-f0-9]{24}$/.test(pointer.id ?? '')) throw Error();
  const folder = path.resolve(data, 'atualizacoes', pointer.id);
  if (fs.realpathSync(folder) !== folder) throw Error();
  const helper = path.join(folder, 'atualizador-worker.cjs'),
    job = path.join(folder, 'job.json');
  const info = JSON.parse(fs.readFileSync(job, 'utf8'));
  if (
    info.root !== fs.realpathSync(root) ||
    info.dataDir !== fs.realpathSync(data) ||
    info.id !== pointer.id
  )
    throw Error();
  const result = cp.spawnSync(process.execPath, [helper, job, '--recuperar'], {
    cwd: folder,
    stdio: 'inherit',
    windowsHide: true,
  });
  const after = JSON.parse(fs.readFileSync(job, 'utf8'));
  console.log(after.mensagem || 'Confira a recuperação no painel.');
  process.exitCode = result.status || 0;
} catch {
  console.error(
    'Não foi possível recuperar automaticamente. Pare bot e painel, confira a pasta de dados e preserve os backups antes de instalar novamente os arquivos oficiais.',
  );
  process.exitCode = 1;
}

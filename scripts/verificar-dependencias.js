/**
 * Confere dependências antes da configuração; não reinstale com o bot ativo.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// Somente arquivos e modulos locais: nao abre o cofre nem conecta ao Discord.
try {
  if (Number(process.versions.node.split('.')[0]) < 24) {
    console.error('Instale Node.js 24 LTS ou superior e reabra esta janela.');
    process.exit(3);
  }
  const root = process.cwd(),
    manifest = JSON.parse(
      readFileSync(resolve(root, 'package.json'), 'utf8').replace(/^\uFEFF/, ''),
    );
  const require = createRequire(resolve(root, 'package.json'));
  const required = process.argv.includes('--cofre')
    ? ['dotenv']
    : Object.keys(manifest.dependencies ?? {});
  const missing = required.filter((name) => {
    try {
      require.resolve(name);
      return false;
    } catch {
      return true;
    }
  });
  if (missing.length) {
    let dataDir = process.env.DATA_DIR;
    if (!dataDir && existsSync(resolve(root, 'runtime.json')))
      dataDir = JSON.parse(
        readFileSync(resolve(root, 'runtime.json'), 'utf8').replace(/^\uFEFF/, ''),
      ).dataDir;
    if (!dataDir && existsSync(resolve(root, '.env'))) {
      const line = /^\s*(?:export\s+)?DATA_DIR\s*=\s*([^\r\n]*)/m
        .exec(readFileSync(resolve(root, '.env'), 'utf8'))?.[1]
        ?.trim();
      dataDir = line?.replace(/^(['"])(.*)\1$/, '$2');
    }
    for (const name of ['bot.pid', 'background.pid', 'painel.pid']) {
      const file = resolve(root, dataDir || './data', name);
      if (!existsSync(file)) continue;
      const pid = Number(readFileSync(file, 'utf8'));
      let alive = false;
      if (Number.isSafeInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 0);
          alive = true;
        } catch (error) {
          alive = error.code === 'EPERM';
        }
      }
      if (alive) {
        console.error(
          'Pare o bot e o segundo plano e feche o painel antes de instalar as dependencias.',
        );
        process.exit(2);
      }
    }
    console.log('Dependencias ausentes ou incompletas: ' + missing.join(', ') + '.');
    process.exit(1);
  }
} catch {
  console.error(
    'Nao foi possivel conferir a instalacao. Extraia o pacote completo e confira as permissoes da pasta.',
  );
  process.exit(4);
}

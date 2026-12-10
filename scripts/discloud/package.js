import { readdirSync, lstatSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import tools from '../atualizador-pacote.cjs';
import { zip } from './zip.js';

export function buildPackage(root = process.cwd()) {
  const files = new Map();
  function add(name) {
    const path = join(root, name),
      stat = lstatSync(path);
    if (stat.isSymbolicLink()) throw Error('Links não permitidos no pacote.');
    if (stat.isDirectory()) {
      for (const file of readdirSync(path).sort()) add(name + '/' + file);
      return;
    }
    if (name.endsWith('.test.js')) return;
    if (!tools.allowed(name)) throw Error('Arquivo não permitido no pacote: ' + name);
    files.set(name, readFileSync(path));
  }
  for (const name of [
    'src',
    'scripts',
    'assets',
    'atalhos',
    'package.json',
    'package-lock.json',
    'requirements.txt',
    'config.example.json',
    'logo.png',
    'README.md',
    'LEIA-ME.md',
    'GUIA-DE-FUNCOES.md',
    'Dockerfile',
    '.dockerignore',
    'discloud.config',
    '.env.example',
    'DISCLOUD.md',
  ])
    add(name);
  // O processamento inicial da hospedagem pode remover package-lock.json.
  // A imagem restaura os mesmos bytes para manter npm ci reproduzível.
  files.set('assets/discloud/npm-lock.json', files.get('package-lock.json'));
  const version = JSON.parse(files.get('package.json')).version;
  const manifest = {
    schema: 1,
    versao: version,
    minimoAtualizador: '3.5.1',
    nodeMajor: 24,
    distribuicao: 'discloud',
    arquivos: [...files].map(([nome, b]) => ({ nome, bytes: b.length, sha256: tools.sha(b) })),
  };
  files.set(tools.MANIFEST, Buffer.from(JSON.stringify(manifest, null, 2) + '\n'));
  const bytes = zip([...files]);
  tools.validatePackage(bytes, version, version);
  return { bytes, version, manifest };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { bytes, version, manifest } = buildPackage();
  mkdirSync('work', { recursive: true });
  const output = resolve('work', 'taverneiro-discloud-v' + version + '.zip');
  writeFileSync(output, bytes);
  mkdirSync('assets/discloud', { recursive: true });
  writeFileSync('assets/discloud/npm-lock.json', readFileSync('package-lock.json'));
  writeFileSync(tools.MANIFEST, JSON.stringify(manifest, null, 2) + '\n');
  console.log('Pacote público preparado: ' + output + ' (sem banco e sem credenciais).');
}

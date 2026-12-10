'use strict';
/** Validação independente do programa: ZIP limitado, manifesto e caminhos sem acesso a dados privados. */
const fs = require('node:fs'),
  path = require('node:path'),
  crypto = require('node:crypto'),
  zlib = require('node:zlib');
const MAX_ZIP = 25 * 1024 * 1024,
  MAX_TOTAL = 100 * 1024 * 1024,
  MANIFEST = 'atualizacao-manifesto.json';
const sha = (bytes) => crypto.createHash('sha256').update(bytes).digest('hex');
function version(value) {
  const m = /^v?(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.exec(value ?? '');
  if (!m || m.slice(1).some((n) => Number(n) > 100000))
    throw Error('Confira a versão: use uma versão estável como 3.4.0.');
  return m.slice(1).map(Number);
}
function compare(a, b) {
  const x = version(a),
    y = version(b);
  for (let n = 0; n < 3; n++) if (x[n] !== y[n]) return x[n] > y[n] ? 1 : -1;
  return 0;
}
function allowed(name) {
  if (
    typeof name !== 'string' ||
    name.length > 220 ||
    name !== name.normalize('NFC') ||
    name.includes('\\') ||
    name.includes(':') ||
    name.startsWith('/') ||
    !/^[A-Za-z0-9._ /-]+$/.test(name)
  )
    return false;
  const parts = name.split('/');
  if (
    parts.some(
      (p) =>
        !p ||
        p === '..' ||
        p === '.' ||
        /[. ]$/.test(p) ||
        /^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\.|$)/i.test(p),
    )
  )
    return false;
  if (
    [
      'config.json',
      'runtime.json',
      '.env',
      'node_modules',
      'data',
      'test',
      '.git',
      '.github',
      'outputs',
      'work',
    ].some((p) => parts.some((n) => n.toLowerCase() === p))
  )
    return false;
  if (
    [
      MANIFEST,
      'package.json',
      'package-lock.json',
      'LEIA-ME.md',
      'README.md',
      'MANUTENCAO.md',
      'GUIA-DE-FUNCOES.md',
      'requirements.txt',
      'logo.png',
      '.prettierrc.json',
      '.prettierignore',
      '.env.example',
      'Dockerfile',
      '.dockerignore',
      'discloud.config',
      'config.example.json',
      'DISCLOUD.md',
    ].includes(name)
  )
    return true;
  if (parts.some((p) => p.startsWith('.'))) return false;
  return (
    /^src\/.+\.js$/.test(name) ||
    /^scripts\/.+\.(?:js|cjs|ps1|vbs)$/.test(name) ||
    /^atalhos\/.+\.(?:cmd|bat)$/.test(name) ||
    /^assets\/.+\.(?:png|jpg|jpeg|webp|gif|ttf|otf|txt|json)$/.test(name)
  );
}
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(bytes) {
  let c = 0xffffffff;
  for (const b of bytes) c = crcTable[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function unpack(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 22 || bytes.length > MAX_ZIP)
    throw Error('Confira o pacote: tamanho ZIP inválido.');
  let end = -1;
  for (let n = bytes.length - 22; n >= Math.max(0, bytes.length - 65557); n--)
    if (
      bytes.readUInt32LE(n) === 0x06054b50 &&
      n + 22 + bytes.readUInt16LE(n + 20) === bytes.length
    ) {
      end = n;
      break;
    }
  if (
    end < 0 ||
    bytes.readUInt16LE(end + 4) ||
    bytes.readUInt16LE(end + 6) ||
    bytes.readUInt16LE(end + 8) !== bytes.readUInt16LE(end + 10)
  )
    throw Error('Confira o pacote: ZIP dividido ou inválido.');
  const count = bytes.readUInt16LE(end + 10),
    size = bytes.readUInt32LE(end + 12),
    start = bytes.readUInt32LE(end + 16);
  if (!count || count > 2000 || start + size !== end)
    throw Error('Confira o pacote: diretório ZIP inválido.');
  let at = start,
    total = 0;
  const files = new Map(),
    names = new Set(),
    ranges = [];
  for (let n = 0; n < count; n++) {
    if (at + 46 > end || bytes.readUInt32LE(at) !== 0x02014b50)
      throw Error('Confira o pacote: entrada ZIP inválida.');
    const flags = bytes.readUInt16LE(at + 8),
      method = bytes.readUInt16LE(at + 10),
      crc = bytes.readUInt32LE(at + 16),
      compressed = bytes.readUInt32LE(at + 20),
      length = bytes.readUInt32LE(at + 24),
      nl = bytes.readUInt16LE(at + 28),
      extra = bytes.readUInt16LE(at + 30),
      comment = bytes.readUInt16LE(at + 32),
      attr = bytes.readUInt32LE(at + 38),
      offset = bytes.readUInt32LE(at + 42);
    if (at + 46 + nl + extra + comment > end)
      throw Error('Confira o pacote: cabeçalho ZIP inválido.');
    const raw = bytes.subarray(at + 46, at + 46 + nl),
      name = raw.toString('utf8');
    at += 46 + nl + extra + comment;
    if (
      !raw.equals(Buffer.from(name, 'utf8')) ||
      !allowed(name) ||
      names.has(name.toLowerCase()) ||
      flags & 0x41 ||
      ![0, 8].includes(method) ||
      ((attr >>> 16) & 0xf000) === 0xa000 ||
      length > 12 * 1024 * 1024 ||
      (total += length) > MAX_TOTAL
    )
      throw Error('Confira o pacote: caminho, link, duplicação ou tamanho não permitido.');
    names.add(name.toLowerCase());
    if (
      offset + 30 > start ||
      bytes.readUInt32LE(offset) !== 0x04034b50 ||
      bytes.readUInt16LE(offset + 8) !== method ||
      bytes.readUInt16LE(offset + 6) !== flags
    )
      throw Error('Confira o pacote: cabeçalho local inválido.');
    const lnl = bytes.readUInt16LE(offset + 26),
      lel = bytes.readUInt16LE(offset + 28),
      data = offset + 30 + lnl + lel;
    if (!bytes.subarray(offset + 30, offset + 30 + lnl).equals(raw) || data + compressed > start)
      throw Error('Confira o pacote: intervalo de arquivo inválido.');
    ranges.push([offset, data + compressed]);
    let content;
    try {
      content =
        method === 0
          ? Buffer.from(bytes.subarray(data, data + compressed))
          : zlib.inflateRawSync(bytes.subarray(data, data + compressed), {
              maxOutputLength: Math.max(1, length),
            });
    } catch {
      throw Error('Confira o pacote: arquivo compactado inválido.');
    }
    if (content.length !== length || crc32(content) !== crc)
      throw Error('Confira o pacote: integridade ZIP inválida.');
    files.set(name, content);
  }
  if (at !== end) throw Error('Confira o pacote: diretório incompleto.');
  ranges.sort((a, b) => a[0] - b[0]);
  for (let n = 1; n < ranges.length; n++)
    if (ranges[n][0] < ranges[n - 1][1]) throw Error('Confira o pacote: arquivos sobrepostos.');
  return files;
}
function validatePackage(bytes, expectedVersion, currentVersion) {
  const files = unpack(bytes);
  let manifest;
  try {
    manifest = JSON.parse(files.get(MANIFEST)?.toString('utf8'));
  } catch {
    throw Error('Confira o pacote: falta um manifesto válido.');
  }
  if (
    manifest?.schema !== 1 ||
    Object.keys(manifest).some(
      (k) =>
        ![
          'schema',
          'versao',
          'minimoAtualizador',
          'nodeMajor',
          'arquivos',
          'remover',
          'distribuicao',
        ].includes(k),
    ) ||
    manifest.versao !== expectedVersion ||
    compare(manifest.minimoAtualizador ?? '3.4.0', currentVersion) > 0 ||
    manifest.nodeMajor !== 24 ||
    !Array.isArray(manifest.arquivos) ||
    manifest.arquivos.length !== files.size - 1 ||
    manifest.arquivos.length < 3
  )
    throw Error('Confira o pacote: versão ou manifesto incompatível com este atualizador.');
  const seen = new Set();
  for (const f of manifest.arquivos) {
    if (
      !f ||
      !allowed(f.nome) ||
      f.nome === MANIFEST ||
      seen.has(f.nome.toLowerCase()) ||
      !/^([a-f0-9]{64})$/.test(f.sha256 ?? '') ||
      !Number.isSafeInteger(f.bytes) ||
      f.bytes < 0 ||
      files.get(f.nome)?.length !== f.bytes ||
      sha(files.get(f.nome)) !== f.sha256
    )
      throw Error('Confira o pacote: arquivos e manifesto não correspondem.');
    seen.add(f.nome.toLowerCase());
  }
  for (const required of ['package.json', 'package-lock.json', 'src/index.js', 'scripts/painel.js'])
    if (!files.has(required)) throw Error('Confira o pacote: faltam arquivos essenciais.');
  if (manifest.distribuicao === 'discloud')
    for (const required of [
      'scripts/discloud/supervisor.js',
      'scripts/discloud/service.js',
      'scripts/discloud/bootstrap.js',
    ])
      if (!files.has(required)) throw Error('Confira o pacote: falta o supervisor da Discloud.');
  let pkg, lock;
  try {
    pkg = JSON.parse(files.get('package.json'));
    lock = JSON.parse(files.get('package-lock.json'));
  } catch {
    throw Error('Confira os metadados do pacote.');
  }
  if (
    Number(process.versions.node.split('.')[0]) < 24 ||
    !/^>=24\.\d+\.\d+$/.test(pkg.engines?.node ?? '') ||
    compare(process.versions.node, pkg.engines.node.slice(2)) < 0
  )
    throw Error('Confira o Node.js: a nova versão exige uma versão mais recente.');
  if (
    pkg.name !== 'taverna-do-norte-bot' ||
    pkg.type !== 'module' ||
    pkg.version !== expectedVersion ||
    lock.version !== pkg.version ||
    lock.packages?.['']?.version !== pkg.version
  )
    throw Error('Confira o pacote: aplicativo ou versão incompatível.');
  if (
    manifest.remover !== undefined &&
    (!Array.isArray(manifest.remover) || manifest.remover.length)
  )
    throw Error('Confira o pacote: remoções não são autorizadas nesta versão do atualizador.');
  return { manifest, files };
}
function safePath(root, name) {
  if (!allowed(name)) throw Error('Confira o destino do arquivo.');
  const canonical = fs.realpathSync(root),
    target = path.resolve(canonical, ...name.split('/'));
  if (!target.startsWith(canonical + path.sep))
    throw Error('Confira o destino: fora da instalação.');
  let current = canonical;
  for (const part of name.split('/')) {
    current = path.join(current, part);
    if (fs.lstatSync(current, { throwIfNoEntry: false })?.isSymbolicLink())
      throw Error('Confira o destino: links não são permitidos.');
    if (fs.existsSync(current) && !fs.realpathSync(current).startsWith(canonical + path.sep))
      throw Error('Confira o destino real do arquivo.');
  }
  return target;
}
module.exports = {
  sha,
  version,
  compare,
  allowed,
  unpack,
  validatePackage,
  safePath,
  MAX_ZIP,
  MANIFEST,
  crc32,
};

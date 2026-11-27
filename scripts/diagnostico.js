/**
 * Diagnóstico geral sem iniciar o bot nem exibir credenciais.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ffmpegPath from 'ffmpeg-static';
import { generateDependencyReport } from '@discordjs/voice';
import { commandPayload } from '../src/commands.js';
import { ytCommand } from '../src/music.js';
import { DatabaseSync } from 'node:sqlite';
import { runtimeDirectory } from '../src/runtime.js';

let failures = 0;
function check(name, fn) {
  try {
    const detail = fn();
    console.log(`OK • ${name}${detail ? `: ${detail}` : ''}`);
  } catch {
    failures++;
    console.error(`FALHA • ${name}`);
  }
}
check('Node.js compatível', () => {
  if (Number(process.versions.node.split('.')[0]) < 24) throw new Error();
  return process.versions.node;
});
check('SQLite nativo', () => {
  const db = new DatabaseSync(':memory:');
  try {
    return db.prepare('SELECT sqlite_version() AS version').get().version;
  } finally {
    db.close();
  }
});
check('Configuração dos canais', () => {
  const c = JSON.parse(readFileSync('config.json', 'utf8'));
  if (!/^\d{17,20}$/.test(c.guildId)) throw new Error();
  return 'Taverna do Norte preenchida';
});
check('Comandos em português', () => `${commandPayload.length} comandos válidos`);
try {
  const { renderLevel } = await import('../src/xp-images.js');
  const png = await renderLevel({
    member: { nome: 'Teste de instalação', total: 100, avatar: '' },
  });
  if (png.subarray(1, 4).toString() !== 'PNG') throw new Error();
  console.log(
    'OK • Cartões de XP: gerador PNG e fontes funcionando, sem precisar conectar ao Discord.',
  );
} catch {
  failures++;
  console.error(
    'FALHA • Cartões de XP: execute atalhos/instalacao/Instalar.cmd e mantenha a pasta assets/fonts junto do programa.',
  );
}
check('FFmpeg', () => {
  if (!existsSync(ffmpegPath)) throw new Error();
  return execFileSync(ffmpegPath, ['-version'], { encoding: 'utf8', windowsHide: true })
    .split('\n')[0]
    .split(' Copyright')[0];
});
check('yt-dlp', () => {
  const cmd = ytCommand();
  return execFileSync(cmd.command, [...cmd.args, '--version'], {
    encoding: 'utf8',
    windowsHide: true,
  }).trim();
});
check('Opus', () => {
  execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      "import OpusScript from 'opusscript'; const e = new OpusScript(48000, 2, OpusScript.Application.AUDIO); const p = e.encode(Buffer.alloc(3840), 960); if (!p.length) process.exit(1); e.delete();",
    ],
    { windowsHide: true },
  );
  return 'codificação de áudio funcionando';
});
console.log(
  existsSync(resolve(runtimeDirectory(), 'taverna.sqlite'))
    ? 'Banco/cofre SQLite presente (credenciais não exibidas).'
    : 'Prepare o cofre com atalhos/instalacao/Configurar.cmd. Isso não impede os testes locais.',
);
console.log(generateDependencyReport());
process.exitCode = failures ? 1 : 0;

import { launchUpdateWorker, resumeAuthorization, assertNoUpdate } from '../src/update-handoff.js';
/**
 * Entrada do painel local; preserve o endereço 127.0.0.1 e a autenticação Discord.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { readFileSync, existsSync, openSync, writeSync, closeSync, unlinkSync } from 'node:fs';
import { resolve } from 'node:path';
import { openRuntime } from '../src/runtime.js';
import { createPanelServer } from '../src/panel-server.js';

assertNoUpdate(process.cwd());
const runtime = openRuntime(process.cwd(), { migrateToken: true });
const lockPath = resolve(runtime.dataDir, 'painel.pid');
if (existsSync(lockPath)) {
  const pid = Number(readFileSync(lockPath, 'utf8'));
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
    runtime.database.close();
    console.error('O painel já está aberto em http://127.0.0.1:8765.');
    process.exit(1);
  }
  unlinkSync(lockPath);
}
const lock = openSync(lockPath, 'wx');
writeSync(lock, String(process.pid));
closeSync(lock);
process.once('exit', () => {
  try {
    if (Number(readFileSync(lockPath, 'utf8')) === process.pid) unlinkSync(lockPath);
  } catch {}
});
const defaults = JSON.parse(
  readFileSync(resolve(runtime.root, 'config.json'), 'utf8').replace(/^\uFEFF/, ''),
);
const { server, controller, origin, updater } = createPanelServer({
  runtime,
  defaults,
  onUpdateReady: async (prepared) => {
    let handed = false;
    try {
      await launchUpdateWorker(prepared);
      handed = true;
      await stop(true);
      process.exit(0);
    } catch {
      if (handed) process.exit(1);
      updater.failHandoff(prepared.id);
      console.error(
        'Não foi possível entregar a atualização ao auxiliar. O bot ficou parado e os backups foram preservados. Abra novamente o painel e prepare a atualização.',
      );
    }
  },
});
server.listen(8765, '127.0.0.1', async () => {
  console.log(
    `Painel protegido: ${origin}\nEntre com Discord. Somente administradores da Taverna podem acessar.`,
  );
  try {
    if (process.argv[2] === '--retomar-atualizacao') {
      const job = resumeAuthorization(runtime, process.argv[3], process.argv[4]);
      if (job?.wasRunning) await controller.start();
    }
  } catch {
    console.error('Não foi possível retomar o bot após a atualização. Confira o estado no painel.');
  }
});
server.on('error', (error) => {
  console.error(
    error.code === 'EADDRINUSE'
      ? 'O painel já está aberto em http://127.0.0.1:8765.'
      : 'Não foi possível abrir o painel.',
  );
  process.exit(1);
});
let stopping = false;
async function stop(updating = false) {
  if (stopping) return;
  stopping = true;
  if (!updating && !controller.background()) await controller.stop().catch(() => {});
  await new Promise((done) => server.close(done));
  runtime.database.close();
}
process.on('SIGINT', () => stop().then(() => process.exit(0)));
process.on('SIGTERM', () => stop().then(() => process.exit(0)));

process.on('message', async (message) => {
  if (message?.type !== 'parar-painel-atualizacao') return;
  try {
    const job = resumeAuthorization(runtime, message.id, message.nonce);
    if (!job) return;
    await controller.stop();
    await stop(true);
    process.exit(0);
  } catch {}
});

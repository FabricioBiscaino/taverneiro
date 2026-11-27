/**
 * Supervisor Windows do bot em segundo plano; mantém processo, estado e logs.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import {
  mkdirSync,
  existsSync,
  readFileSync,
  writeFileSync,
  openSync,
  closeSync,
  unlinkSync,
  renameSync,
  appendFileSync,
  statSync,
} from 'node:fs';
import { openRuntime } from '../src/runtime.js';
import { sanitizeLogMessage } from '../src/seguranca/logs.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
process.chdir(root);
if(existsSync(resolve(root,'.taverneiro-atualizando.json')))throw new Error('Uma atualização está em andamento. Aguarde ou execute Recuperar atualizacao antes de iniciar.');
const runtime = openRuntime(root, { migrateToken: true });
const data = runtime.dataDir;
let botSecret = '';
try {
  botSecret = runtime.vault.get('bot_token');
} catch {}
runtime.database.close();
mkdirSync(data, { recursive: true });
const lock = resolve(data, 'background.pid'),
  statusPath = resolve(data, 'background-status.json');
const stopPath = resolve(data, 'background-stop'),
  logPath = resolve(data, 'background.log');
const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return e.code === 'EPERM';
  }
};
if (existsSync(lock)) {
  const oldPid = Number(readFileSync(lock, 'utf8'));
  if (Number.isSafeInteger(oldPid) && oldPid > 0 && alive(oldPid)) process.exit(0);
  unlinkSync(lock);
}
const fd = openSync(lock, 'wx');
writeFileSync(fd, String(process.pid));
closeSync(fd);
if (existsSync(stopPath)) unlinkSync(stopPath);
let child,
  retry,
  stopping = false,
  attempts = 0;
const state = {
  supervisorPid: process.pid,
  botPid: null,
  online: false,
  iniciadoEm: new Date().toISOString(),
  reinicios: 0,
  mensagem: 'Iniciando em segundo plano.',
};
// A saída do processo filho passa pelo mesmo filtro de credenciais do bot principal.
const redact = (value) => sanitizeLogMessage(value, { secrets: [botSecret], maxLength: 1000 });
function save() {
  state.atualizadoEm = new Date().toISOString();
  writeFileSync(`${statusPath}.tmp`, JSON.stringify(state, null, 2), { mode: 0o600 });
  renameSync(`${statusPath}.tmp`, statusPath);
}
function log(value) {
  if (existsSync(logPath) && statSync(logPath).size > 1024 * 1024) {
    if (existsSync(`${logPath}.1`)) unlinkSync(`${logPath}.1`);
    renameSync(logPath, `${logPath}.1`);
  }
  appendFileSync(logPath, `[${new Date().toISOString()}] ${redact(value)}\n`, { mode: 0o600 });
}
function start() {
  if (stopping || existsSync(resolve(root,'.taverneiro-atualizando.json'))) return;
  // O lock do processo principal também protege contra execução manual duplicada.
  state.online = false;
  state.mensagem = 'Conectando ao Discord em segundo plano.';
  save();
  const started = Date.now();
  child = fork(resolve(root, 'src/index.js'), [], {
    cwd: root,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  state.botPid = child.pid ?? null;
  save();
  log(`Processo do Taverneiro iniciado (PID ${child.pid}).`);
  const output = (stream) => {
    let pending = '';
    stream.setEncoding('utf8');
    stream.on('data', (chunk) => {
      pending += chunk;
      const lines = pending.split(/\r?\n/);
      pending = lines.pop();
      for (const line of lines.filter(Boolean)) {
        log(line);
        if (line.includes('Bot em execução.')) {
          state.online = true;
          state.mensagem = 'Taverneiro online em segundo plano.';
          attempts = 0;
          save();
        }
      }
      // Evita acumular uma saída sem quebra de linha indefinidamente.
      if (pending.length > 8000) {
        log(pending);
        pending = '';
      }
    });
    stream.on('end', () => {
      if (pending) log(pending);
    });
  };
  output(child.stdout);
  output(child.stderr);
  child.once('error', (error) =>
    log(`Não foi possível iniciar o bot (${error.code ?? 'erro do processo'}).`),
  );
  child.once('close', (code, signal) => {
    child = null;
    state.botPid = null;
    state.online = false;
    log(`Processo encerrado: código ${code ?? 'não informado'}, sinal ${signal ?? 'nenhum'}.`);
    if (stopping) return finish();
    if (Date.now() - started > 300000) attempts = 0;
    attempts++;
    const delay = Math.min(300000, 10000 * 2 ** Math.min(attempts - 1, 5));
    state.reinicios++;
    state.mensagem = `Reconectando em ${delay / 1000} segundos.`;
    save();
    retry = setTimeout(start, delay);
  });
}
function finish() {
  state.botPid = null;
  state.online = false;
  state.mensagem = 'Taverneiro parado.';
  save();
  clearInterval(monitor);
  for (const path of [lock, stopPath]) if (existsSync(path)) unlinkSync(path);
  process.exit(0);
}
function stop() {
  if (stopping || existsSync(resolve(root,'.taverneiro-atualizando.json'))) return;
  stopping = true;
  clearTimeout(retry);
  state.mensagem = 'Encerrando o Taverneiro…';
  save();
  if (!child) return finish();
  if (child.connected) child.send({ type: 'parar' });
  const deadline = setTimeout(() => {
    if (child) child.kill();
  }, 8000);
  deadline.unref();
}
let lastHeartbeat = Date.now();
const monitor = setInterval(() => {
  if (existsSync(stopPath)) stop();
  else if (Date.now() - lastHeartbeat >= 15000) {
    save();
    lastHeartbeat = Date.now();
  }
}, 1500);
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.once('exit', () => {
  try {
    if (existsSync(lock) && readFileSync(lock, 'utf8') === String(process.pid)) unlinkSync(lock);
  } catch {}
});
save();
start();

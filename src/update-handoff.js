/** Entrega ao processo auxiliar e retomada interna autorizada pelo administrador, sem rota pública de controle. */
import { spawn } from 'node:child_process';
import { resolve, dirname } from 'node:path';
import { readFileSync, existsSync, realpathSync } from 'node:fs';
import { timingSafeEqual } from 'node:crypto';
import worker from '../scripts/atualizador-worker.cjs';
import { BOT_VERSION } from './discord-http.js';
export function assertNoUpdate(root = process.cwd()) {
  if (existsSync(resolve(root, '.taverneiro-atualizando.json')))
    throw new Error(
      'Uma atualização está em andamento. Aguarde ou use o atalho Recuperar atualizacao antes de iniciar.',
    );
}
export async function launchUpdateWorker(prepared) {
  const job = worker.readJob(prepared.file);
  if (
    dirname(prepared.helper) !== dirname(prepared.file) ||
    prepared.helper !== resolve(job.dataDir, 'atualizacoes', job.id, 'atualizador-worker.cjs')
  )
    throw Error('Processo auxiliar de atualização inválido.');
  const child = spawn(
    process.execPath,
    [prepared.helper, prepared.file, ...(prepared.recover ? ['--recuperar'] : [])],
    {
      cwd: dirname(prepared.file),
      detached: true,
      windowsHide: true,
      stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    },
  );
  await new Promise((resolveReady, reject) => {
    const timer = setTimeout(
      () => reject(new Error('O processo auxiliar não confirmou a inicialização.')),
      10000,
    );
    child.once('error', () => {
      clearTimeout(timer);
      reject(new Error('Não foi possível iniciar o processo auxiliar.'));
    });
    child.once('message', (message) => {
      if (message?.type === 'atualizador-pronto') {
        clearTimeout(timer);
        resolveReady();
      }
    });
    child.once('exit', () => {
      clearTimeout(timer);
      reject(new Error('O processo auxiliar encerrou antes de iniciar.'));
    });
  });
  child.unref();
  return child;
}
export function resumeAuthorization(runtime, id, nonce) {
  if (!/^[a-f0-9]{24}$/.test(id ?? '') || !/^[a-f0-9]{48}$/.test(nonce ?? '')) return null;
  const pointer = JSON.parse(
    readFileSync(resolve(runtime.dataDir, 'ultima-atualizacao.json'), 'utf8'),
  );
  if (pointer.id !== id) return null;
  const job = worker.readJob(resolve(runtime.dataDir, 'atualizacoes', id, 'job.json'));
  if (
    job.root !== realpathSync(runtime.root) ||
    !worker.alive(job.helperPid) ||
    !timingSafeEqual(Buffer.from(job.nonce), Buffer.from(nonce))
  )
    return null;
  const expected =
    job.estado === 'validando'
      ? job.toVersion
      : job.estado === 'retomando_anterior'
        ? job.fromVersion
        : null;
  if (expected !== BOT_VERSION) return null;
  return job;
}

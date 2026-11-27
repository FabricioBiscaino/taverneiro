/**
 * Controle local do processo do bot pelo painel.
 * Não aceite comandos de sistema ou caminhos arbitrários vindos do navegador.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

export class PanelControl {
  constructor(runtime) {
    this.runtime = runtime;
    this.child = null;
    this.message = 'Taverneiro parado.';
    this.online = false;
  }
  background() {
    return (
      process.platform === 'win32' &&
      existsSync(resolve(this.runtime.dataDir, 'windows-background.json'))
    );
  }
  status() {
    if (this.background()) {
      try {
        const saved = JSON.parse(
          readFileSync(resolve(this.runtime.dataDir, 'background-status.json'), 'utf8'),
        );
        process.kill(saved.supervisorPid, 0);
        return { executando: true, online: !!saved.online, segundoPlano: true };
      } catch {
        return { executando: false, online: false, segundoPlano: true };
      }
    }
    let running = !!this.child;
    if (!running) {
      try {
        const pid = Number(readFileSync(resolve(this.runtime.dataDir, 'bot.pid'), 'utf8'));
        if (Number.isSafeInteger(pid) && pid > 0) {
          process.kill(pid, 0);
          running = true;
        }
      } catch {}
    }
    return { executando: running, online: this.child ? this.online : false, segundoPlano: false };
  }
  command(action) {
    return execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-ExecutionPolicy',
        'Bypass',
        '-File',
        resolve(this.runtime.root, 'scripts/windows-background.ps1'),
        '-Acao',
        action,
      ],
      { windowsHide: true, encoding: 'utf8', timeout: 30000, stdio: ['ignore', 'pipe', 'pipe'] },
    );
  }
  async start() {
    if (!this.runtime.vault.has('bot_token'))
      throw new Error('Cadastre o token com atalhos/instalacao/Configurar.cmd.');
    if (this.status().executando) return;
    if (this.background()) {
      this.command('Iniciar');
      return;
    }
    this.online = false;
    this.child = spawn(process.execPath, ['src/index.js'], {
      cwd: this.runtime.root,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    });
    this.child.stdout.on('data', (bytes) => {
      if (bytes.toString().includes('Bot em execução.')) this.online = true;
    });
    this.child.stderr.resume();
    this.child.on('error', () => {
      this.child = null;
      this.online = false;
    });
    this.child.on('exit', () => {
      this.child = null;
      this.online = false;
    });
  }
  async stop() {
    if (this.background()) {
      this.command('Parar');
      return;
    }
    if (!this.child) {
      if (this.status().executando)
        throw new Error(
          'O bot foi iniciado em outra janela. Encerre aquela instância antes de atualizar suas configurações.',
        );
      return;
    }
    const child = this.child;
    await new Promise((resolveStop, reject) => {
      const timeout = setTimeout(() => {
        if (child.exitCode === null) child.kill();
        reject(new Error('O bot ainda está encerrando. Aguarde antes de salvar.'));
      }, 10000);
      child.once('exit', () => {
        clearTimeout(timeout);
        resolveStop();
      });
      if (child.connected) child.send({ type: 'parar' });
      else child.kill();
    });
  }
}

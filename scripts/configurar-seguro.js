/**
 * Recebe credenciais apenas localmente e grava no cofre; não imprima os valores recebidos.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { readFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { openRuntime } from '../src/runtime.js';
import { discordHeaders } from '../src/discord-http.js';

const runtime = openRuntime(process.cwd(), { migrateToken: true });
try {
  if (process.argv.includes('--status')) {
    console.log(
      JSON.stringify({
        tokenConfigurado: runtime.vault.has('bot_token'),
        oauthConfigurado: runtime.vault.has('oauth_client_secret'),
        membersIntent: runtime.settings.data.membersIntent,
        dataDir: runtime.dataDir,
      }),
    );
  } else if (process.argv.includes('--migrar'))
    console.log('Migração concluída: credencial no cofre criptografado e dados no SQLite.');
  else {
    try {
      const pid = Number(readFileSync(resolve(runtime.dataDir, 'bot.pid'), 'utf8'));
      if (pid > 0) {
        process.kill(pid, 0);
        throw new Error('Pare o bot antes de alterar o cofre.');
      }
    } catch (error) {
      if (error.message === 'Pare o bot antes de alterar o cofre.') throw error;
    }
    let input = '';
    for await (const chunk of process.stdin) {
      input += chunk;
      if (input.length > 4096) throw new Error('Preenchimento inválido.');
    }
    const data = JSON.parse(input),
      token = String(data.token ?? '').trim(),
      secret = String(data.oauthSecret ?? '').trim();
    if (token) {
      if (!/^[\w.-]{30,200}$/.test(token)) throw new Error('Formato do token inválido.');
      const response = await fetch('https://discord.com/api/v10/users/@me', {
        headers: discordHeaders(runtime.settings.data.applicationId, {
          Authorization: 'Bot ' + token,
        }),
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) throw new Error('O Discord não aceitou o token informado.');
      const bot = await response.json();
      if (!bot.bot || bot.id !== runtime.settings.data.applicationId)
        throw new Error('Use o token da aplicação Taverneiro configurada.');
      runtime.vault.set('bot_token', token);
    }
    if (secret) {
      if (!/^[\w.-]{20,200}$/.test(secret)) throw new Error('Formato do Client Secret inválido.');
      runtime.vault.set('oauth_client_secret', secret);
    }
    if (typeof data.members === 'boolean') {
      runtime.settings.reload();
      runtime.settings.data.membersIntent = data.members;
      runtime.settings.save();
    }
    if (!runtime.vault.has('bot_token')) throw new Error('O cofre ainda não tem um token.');
    await runtime.database.backup(resolve(runtime.dataDir, 'backups'), { force: true });
    console.log('Cofre atualizado. Nenhuma credencial foi exibida nem gravada em .env.');
  }
} catch (error) {
  console.error(
    error instanceof SyntaxError
      ? 'Preenchimento inválido.'
      : /^(Pare|Formato|O Discord|Use o token|O cofre|Este cofre|Não foi|Neste sistema)/.test(
            error.message,
          )
        ? error.message
        : 'Não foi possível configurar o cofre. Confira a conexão, o usuário e as permissões da pasta.',
  );
  process.exitCode = 1;
} finally {
  runtime.database.close();
}

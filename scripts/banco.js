/**
 * Manutenção e backup do SQLite; use os atalhos correspondentes com dados preservados.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { openRuntime, runtimeDirectory } from '../src/runtime.js';
import { restoreDatabase } from '../src/restore.js';
import { resolve, basename } from 'node:path';
try {
  if (process.argv[2] === '--restaurar') {
    if (!process.argv[3]) throw new Error('Informe o caminho do backup escolhido.');
    const result = restoreDatabase(runtimeDirectory(), process.argv[3]);
    console.log(
      'Banco restaurado. A versão anterior foi preservada em ' +
        result.previous +
        '. Cadastre as credenciais novamente se mudou de computador ou de usuário.',
    );
  } else {
    const runtime = openRuntime();
    try {
      const file = await runtime.database.backup(resolve(runtime.dataDir, 'backups'), {
        force: true,
      });
      console.log('Backup SQLite verificado: ' + basename(file));
    } finally {
      runtime.database.close();
    }
  }
} catch {
  console.error(
    'Não foi possível concluir. Confira o arquivo, as permissões e se bot/painel estão parados para restaurar. Nenhuma credencial foi exibida.',
  );
  process.exitCode = 1;
}

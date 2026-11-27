/**
 * Diagnóstico autenticado do acesso ao painel; preserve a ocultação dos segredos.
 * Execute pelos atalhos documentados no LEIA-ME.md.
 */
import { readFileSync } from 'node:fs';
import { openRuntime } from '../src/runtime.js';
import { diagnosePanelAccess } from '../src/panel-diagnostic.js';

let runtime;
try {
  console.log(
    'TAVERNEIRO - DIAGNOSTICO DO PAINEL\nNenhuma credencial sera exibida. O bot nao sera iniciado.',
  );
  runtime = openRuntime();
  const config = JSON.parse(readFileSync('config.json', 'utf8').replace(/^\uFEFF/, ''));
  console.log('Comunidade configurada no painel: ' + config.guildId);
  const result = await diagnosePanelAccess({
    vault: runtime.vault,
    applicationId: runtime.settings.data.applicationId,
    guildId: config.guildId,
  });
  for (const check of result.checks)
    console.log(`${check.ok ? 'OK' : 'FALHA'} - ${check.mensagem}`);
  process.exitCode = result.ok ? 0 : 1;
} catch {
  console.error(
    'FALHA - Nao consegui abrir o diagnostico. Execute atalhos/instalacao/Instalar.cmd e depois atalhos/instalacao/Configurar.cmd.',
  );
  process.exitCode = 1;
} finally {
  runtime?.database.close();
}

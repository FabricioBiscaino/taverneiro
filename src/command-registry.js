/**
 * Carregamento e validação dos módulos de comandos.
 * Preserve a checagem dos exports e a rejeição de nomes duplicados.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { commandFolder, commandFiles } from './command-files.js';

// Cada arquivo em comando/ contém a definição e a execução de um comando principal.
const files = commandFiles;
const modules = await Promise.all(files.map((file) => import(new URL(file, commandFolder).href)));
export const commandModules = new Map();
for (const [index, module] of modules.entries()) {
  const name = module.data?.name;
  if (
    typeof name !== 'string' ||
    typeof module.data?.toJSON !== 'function' ||
    typeof module.execute !== 'function' ||
    typeof module.activity !== 'boolean'
  ) {
    throw new Error(`Comando inválido: ${files[index]}. Exporte data, execute e activity.`);
  }
  if (files[index] !== `${name}.js` || commandModules.has(name))
    throw new Error(`Nome de comando duplicado ou incompatível com o arquivo: ${files[index]}.`);
  commandModules.set(name, module);
}
export const activityCommandNames = new Set(
  [...commandModules].filter(([, module]) => module.activity).map(([name]) => name),
);

/**
 * Catálogo público dos comandos para registro no Discord.
 * Altere a definição no arquivo correspondente em src/comando.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { commandModules } from './command-registry.js';
import { isCommandVisible } from './command-visibility.js';

export const commands = [...commandModules.values()].map((module) => module.data);
export const commandPayload = commands.map((command) => command.toJSON());

export function visibleCommandPayload(config) {
  return commands
    .filter((command) => isCommandVisible(config, command.name))
    .map((command) => command.toJSON());
}

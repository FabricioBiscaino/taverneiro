/**
 * Ponte dos comandos de participação para o serviço de atividades.
 * Um comando principal continua em cada arquivo de src/comando.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { commandModules, activityCommandNames } from './command-registry.js';
export { ACTIVITY_CHANNELS } from './activity-channels.js';
export { activityCommandNames };
export const activityCommands = [...commandModules.values()]
  .filter((module) => module.activity)
  .map((module) => module.data);

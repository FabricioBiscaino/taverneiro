/**
 * Sincronização dos comandos habilitados com o Discord.
 * A seleção fica no painel; não registre comandos em aplicações ou servidores diferentes.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { visibleCommandPayload } from './commands.js';

export async function syncGuildCommands(application, config) {
  const payload = visibleCommandPayload(config);
  // O registro é exclusivo desta aplicação e da comunidade configurada.
  await application.commands.set(payload, config.guildId);
  return payload.length;
}

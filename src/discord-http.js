/**
 * Identificação do aplicativo e versão nas consultas ao Discord.
 * A versão vem de package.json; nunca inclua tokens ou dados de membros na identificação HTTP.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { readFileSync } from 'node:fs';

export const BOT_VERSION =
  JSON.parse(
    readFileSync(new URL('../package.json', import.meta.url), 'utf8').replace(/^\uFEFF/, ''),
  ).version ?? '2.0.0';
export function discordHeaders(applicationId, extra = {}) {
  return {
    'User-Agent': `DiscordBot (https://discord.com/users/${applicationId}, ${BOT_VERSION}) Taverneiro`,
    Accept: 'application/json',
    ...extra,
  };
}

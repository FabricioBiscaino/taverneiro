/**
 * Descoberta dos arquivos da pasta de comandos.
 * Cada arquivo deve corresponder a um comando principal em src/comando.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { readdirSync } from 'node:fs';

export const commandFolder = new URL('./comando/', import.meta.url);
export const commandFiles = Object.freeze(
  readdirSync(commandFolder, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.js'))
    .map((entry) => entry.name)
    .sort(),
);
export const commandNames = Object.freeze(commandFiles.map((file) => file.slice(0, -3)));

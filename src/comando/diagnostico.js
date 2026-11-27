/**
 * Comando /diagnostico: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { cmd } from '../command-builders.js';
import { diagnose } from '../activities-jobs.js';

export const data = cmd(
  'diagnostico',
  'Equipe: confira permissões, fontes e falhas sem expor credenciais.',
).setDefaultMemberPermissions(P.ManageGuild);

export const activity = true;

export async function execute(i, s) {
  s.manager(i);
  return diagnose(s, i);
}

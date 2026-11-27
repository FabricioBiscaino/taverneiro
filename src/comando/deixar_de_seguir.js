/**
 * Comando /deixar_de_seguir: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { requirePermission } from '../utils.js';

export const data = command('deixar_de_seguir', 'Equipe: pare de acompanhar um jogo.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addIntegerOption((o) =>
    o.setName('aplicativo').setDescription('Número do app Steam').setRequired(true).setMinValue(1),
  );

export const activity = false;

export async function execute(i, context) {
  const { state } = context;
  const o = i.options;
  requirePermission(i, P.ManageGuild);
  delete (state.data.seguidos ??= {})[String(o.getInteger('aplicativo', true))];
  state.save();
  return i.editReply('✅ Jogo removido dos acompanhamentos.');
}

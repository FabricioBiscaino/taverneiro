/**
 * Comando /painel: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { requirePermission } from '../utils.js';
import { panel } from '../community.js';

export const data = command(
  'painel',
  'Publique um painel de atalhos da Taverna.',
).setDefaultMemberPermissions(P.ManageGuild);

export const activity = false;

export async function execute(i, context) {
  const { configStore } = context;
  const cfg = () => configStore.data;
  requirePermission(i, P.ManageGuild);
  await i.channel.send(panel(cfg()));
  return i.editReply('🐉 Painel da Taverna publicado neste canal.');
}

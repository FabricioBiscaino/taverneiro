/**
 * Comando /seguir: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { text, UserError, requirePermission } from '../utils.js';
import { gameDetails } from '../steam.js';

export const data = command('seguir', 'Equipe: acompanhe o preço de um jogo da Steam.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addIntegerOption((o) =>
    o
      .setName('aplicativo')
      .setDescription('Número do app no link da Steam')
      .setRequired(true)
      .setMinValue(1),
  );

export const activity = false;

export async function execute(i, context) {
  const { configStore, state } = context;
  const cfg = () => configStore.data;
  const o = i.options;
  requirePermission(i, P.ManageGuild);
  const id = String(o.getInteger('aplicativo', true)),
    followed = (state.data.seguidos ??= {});
  if (!followed[id] && Object.keys(followed).length >= 25)
    throw new UserError('A Taverna já acompanha 25 jogos. Remova um com /deixar_de_seguir.');
  const game = await gameDetails(id);
  if (!game.price_overview)
    throw new UserError('Esse jogo não tem um preço regional disponível para acompanhar.');
  followed[id] = { nome: game.name, preco: game.price_overview.final };
  state.save();
  return i.editReply(
    `✅ Acompanhando **${text(game.name)}**. Novas quedas de preço em promoção serão avisadas em <#${cfg().canais.promocoes}>.`,
  );
}

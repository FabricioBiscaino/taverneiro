/**
 * Comando /steam: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';
import { embed, money, text } from '../utils.js';
import { searchGame } from '../steam.js';

export const data = command('steam', 'Pesquise jogos e preços da Steam no Brasil.').addStringOption(
  (o) => o.setName('jogo').setDescription('Nome do jogo').setRequired(true).setMaxLength(100),
);

export const activity = false;

export async function execute(i, context) {
  const o = i.options;
  const games = await searchGame(o.getString('jogo', true));
  return i.editReply({
    embeds: [
      embed(
        '🎮 Busca na Steam • Brasil',
        games.length
          ? games
              .map(
                (g) =>
                  `**[${text(g.name)}](https://store.steampowered.com/app/${g.id}/)**\n**Preço na loja:** ${g.price ? money(g.price.final, g.price.currency) : 'Não informado; consulte a página do jogo.'}\n**Identificador Steam:** ${g.id}`,
              )
              .join('\n\n')
          : 'Nenhum jogo foi encontrado para esta busca. Confira o nome e tente novamente.',
      ),
    ],
  });
}

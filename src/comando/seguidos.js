/**
 * Comando /seguidos: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';
import { embed, text } from '../utils.js';

export const data = command('seguidos', 'Veja os jogos acompanhados pela Taverna.');

export const activity = false;

export async function execute(i, context) {
  const { state } = context;
  return i.editReply({
    embeds: [
      embed(
        '🎯 Jogos acompanhados',
        Object.entries(state.data.seguidos ?? {})
          .map(([id, game]) => `**${text(game.nome)}**\n**Identificador Steam:** ${id}`)
          .join('\n\n') ||
          'Nenhum jogo está sendo acompanhado. A equipe pode usar `/seguir` para iniciar o monitoramento de um jogo da Steam.',
      ),
    ],
  });
}

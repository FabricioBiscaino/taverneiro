/**
 * Comando /dados: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd } from '../command-builders.js';
import { rollDice } from '../activities-core.js';
import { mention } from '../activities-cards.js';

export const data = cmd('dados', 'Role dados para RPG, sorteios e desempates.').addStringOption(
  (o) =>
    o
      .setName('rolagem')
      .setDescription('Exemplo: 2d20 ou 1d20+5')
      .setRequired(true)
      .setMaxLength(20),
);

export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const roll = rollDice(o.getString('rolagem', true));
  const payload = s.view(
    '🎲 Dados do Destino',
    `**Jogador:** ${mention(i.user.id)}\n**Rolagem:** ${roll.quantidade}d${roll.faces}${roll.modificador >= 0 ? '+' : ''}${roll.modificador}\n**Resultado de cada dado:** ${roll.resultados.join(', ')}\n\n**Total da rolagem: ${roll.total}**`,
  );
  const posted = await i.channel.send(payload);
  return s.reply(`🎲 Rolagem publicada: ${posted.url}`);
}

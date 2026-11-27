/**
 * Comando /ranking: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';

export const data = command('ranking', 'Veja o quadro de honra em imagem.')
  .addStringOption((o) =>
    o
      .setName('tipo')
      .setDescription('Geral ou pontos do mês')
      .addChoices({ name: 'Geral', value: 'geral' }, { name: 'Mensal', value: 'mensal' }),
  )
  .addIntegerOption((o) =>
    o
      .setName('pagina')
      .setDescription('10 aventureiros por página')
      .setMinValue(1)
      .setMaxValue(10000),
  );

export const activity = false;

export async function execute(i, context) {
  const { services } = context;
  const { xp } = services;
  const o = i.options;
  return i.editReply(await xp.ranking(o.getString('tipo') ?? 'geral', o.getInteger('pagina') ?? 1));
}

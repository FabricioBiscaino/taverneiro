/**
 * Comando /nivel: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';
import { UserError } from '../utils.js';

export const data = command('nivel', 'Veja seu cartão de nível e progresso na Taverna.')
  .addUserOption((o) => o.setName('membro').setDescription('Veja o progresso de outro aventureiro'))
  .addIntegerOption((o) =>
    o
      .setName('meta')
      .setDescription('Sua meta de nível; 0 remove a meta pessoal')
      .setMinValue(0)
      .setMaxValue(1000),
  );

export const activity = false;

export async function execute(i, context) {
  const { services } = context;
  const { xp } = services;
  const o = i.options;
  const user = o.getUser('membro') ?? i.user;
  const member = await i.guild.members.fetch(user.id).catch((error) => {
    if (error.code === 10007) return null;
    throw error;
  });
  if (!member) throw new UserError('Não encontrei essa pessoa na Taverna.');
  return i.editReply(
    await xp.level(member, { metaNivel: o.getInteger?.('meta'), solicitante: i.user.id }),
  );
}

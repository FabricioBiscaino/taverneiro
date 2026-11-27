/**
 * Comando /protecao: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { requirePermission } from '../utils.js';

export const data = command('protecao', 'Configure a proteção contra excesso de mensagens.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addBooleanOption((o) =>
    o
      .setName('ativo')
      .setDescription('Ativar o detector de excesso de mensagens')
      .setRequired(true),
  )
  .addIntegerOption((o) =>
    o
      .setName('limite')
      .setDescription('Quantidade de mensagens na janela')
      .setMinValue(5)
      .setMaxValue(30),
  )
  .addIntegerOption((o) =>
    o
      .setName('janela')
      .setDescription('Janela de observação em segundos')
      .setMinValue(5)
      .setMaxValue(60),
  )
  .addBooleanOption((o) =>
    o
      .setName('silenciar')
      .setDescription('Aplicar 1 minuto de espera; caso contrário, apenas registrar'),
  );

export const activity = false;

export async function execute(i, context) {
  const { configStore } = context;
  const cfg = () => configStore.data;
  const o = i.options;
  requirePermission(i, P.ManageGuild);
  cfg().protecao ??= { ativo: false, limite: 8, janelaSegundos: 10, silenciar: false };
  cfg().protecao.ativo = o.getBoolean('ativo', true);
  if (o.getInteger('limite') !== null) cfg().protecao.limite = o.getInteger('limite');
  if (o.getInteger('janela') !== null) cfg().protecao.janelaSegundos = o.getInteger('janela');
  if (o.getBoolean('silenciar') !== null) cfg().protecao.silenciar = o.getBoolean('silenciar');
  configStore.save();
  return i.editReply(
    `✅ Proteção ${cfg().protecao.ativo ? 'ativada' : 'pausada'}: ${cfg().protecao.limite} mensagens em ${cfg().protecao.janelaSegundos} segundos. Ação: ${cfg().protecao.silenciar ? 'tempo de espera de 1 minuto' : 'apenas registrar na auditoria'}.`,
  );
}

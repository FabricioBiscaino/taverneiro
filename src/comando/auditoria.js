/**
 * Comando /auditoria: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { UserError, requirePermission } from '../utils.js';
import { userInfo } from '../audit-format.js';

export const data = command('auditoria', 'Teste os registros; configure a auditoria pelo painel.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand((s) =>
    s.setName('testar').setDescription('Envie um registro de teste para a auditoria.'),
  );

export const activity = false;

export async function execute(i, context) {
  const { configStore, services } = context;
  const { community } = services;
  const cfg = () => configStore.data;
  const sub = i.options.getSubcommand(false);
  requirePermission(i, P.ManageGuild);
  if (sub !== 'testar')
    throw new UserError('Configure a auditoria exclusivamente pelo painel do Taverneiro.');
  if (!cfg().auditoria.ativo)
    throw new UserError('A auditoria está pausada. Ative pelo painel do Taverneiro.');
  const sent = await community.audit(
    'Teste do Taverneiro',
    'A entrega de registros neste canal está funcionando. Nenhuma ação de moderação foi aplicada.',
    [
      { name: '👤 Quem solicitou', value: userInfo(i.user), inline: true },
      { name: '📍 Onde foi solicitado', value: `<#${i.channelId}>`, inline: true },
      {
        name: '🔎 Como ler os próximos registros',
        value:
          'Os registros administrativos mostram quem realizou a ação, o que foi afetado, o motivo e as alterações de antes e depois quando fornecidas pelo Discord.',
      },
    ],
  );
  if (!sent)
    throw new UserError(
      'O teste foi filtrado: ative eventos do servidor e confira o destino no menu Auditoria do painel.',
    );
  return i.editReply(`✅ Registro de teste enviado para <#${cfg().canais.auditoria}>.`);
}

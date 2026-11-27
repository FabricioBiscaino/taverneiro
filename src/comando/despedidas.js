/**
 * Comando /despedidas: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { requirePermission } from '../utils.js';
import { farewellEmbed } from '../community.js';

export const data = command('despedidas', 'Configure os avisos de saída de aventureiros.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName('testar')
      .setDescription('Veja uma prévia privada da despedida, sem sair do servidor.'),
  )
  .addSubcommand((s) =>
    s
      .setName('configurar')
      .setDescription('Ative ou pause os avisos de saída.')
      .addBooleanOption((o) =>
        o.setName('ativo').setDescription('Enviar despedidas').setRequired(true),
      ),
  );

export const activity = false;

export async function execute(i, context) {
  const { configStore, membersEnabled } = context;
  const cfg = () => configStore.data;
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  requirePermission(i, P.ManageGuild);
  if (sub === 'testar')
    return i.editReply({
      embeds: [farewellEmbed(i.member)],
      content: `Prévia privada de saída — você continua no servidor.${membersEnabled ? '' : ' Ative Server Members Intent para receber saídas automáticas.'}`,
    });
  cfg().despedidas ??= { ativo: false };
  cfg().despedidas.ativo = o.getBoolean('ativo', true);
  configStore.save();
  return i.editReply(
    `✅ Despedidas ${cfg().despedidas.ativo ? 'ativadas' : 'pausadas'}.${cfg().canais.despedidas ? ` Destino: <#${cfg().canais.despedidas}>.` : ' Escolha o destino com /configurar despedidas.'}${membersEnabled ? '' : ' Habilite Server Members Intent para receber as saídas.'}`,
  );
}

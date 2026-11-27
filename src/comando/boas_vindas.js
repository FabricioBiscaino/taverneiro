/**
 * Comando /boas_vindas: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { UserError, requirePermission, assertRoleSafe } from '../utils.js';
import { welcomeEmbed } from '../community.js';

export const data = command('boas_vindas', 'Configure a recepção de aventureiros.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand((s) =>
    s.setName('testar').setDescription('Veja uma prévia privada da mensagem de entrada.'),
  )
  .addSubcommand((s) =>
    s
      .setName('configurar')
      .setDescription('Ative a recepção e um cargo comum opcional.')
      .addBooleanOption((o) => o.setName('ativo').setDescription('Enviar boas-vindas'))
      .addRoleOption((o) =>
        o.setName('cargo').setDescription('Cargo comum depois da triagem de regras'),
      )
      .addBooleanOption((o) =>
        o.setName('remover_cargo').setDescription('Desativar o cargo automático'),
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
      embeds: [welcomeEmbed(i.member, cfg())],
      content: membersEnabled
        ? 'Prévia privada:'
        : 'Prévia privada. Ative o Server Members Intent para receber eventos de entrada.',
    });
  const role = o.getRole('cargo');
  if (role) {
    const me = i.guild.members.me ?? (await i.guild.members.fetchMe());
    if (!me.permissions.has(P.ManageRoles))
      throw new UserError('O bot precisa de Gerenciar cargos para atribuir o cargo de entrada.');
    assertRoleSafe(role, i.guild, me);
    cfg().boasVindas.cargoId = role.id;
  }
  if (o.getBoolean('remover_cargo')) cfg().boasVindas.cargoId = '';
  if (o.getBoolean('ativo') !== null) cfg().boasVindas.ativo = o.getBoolean('ativo');
  configStore.save();
  return i.editReply(
    `✅ Recepção configurada.${membersEnabled ? '' : ' Habilite Server Members Intent para fazê-la funcionar.'}`,
  );
}

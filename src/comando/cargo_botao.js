/**
 * Comando /cargo_botao: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P, ActionRowBuilder, ButtonBuilder, ButtonStyle } from 'discord.js';
import { command } from '../command-builders.js';
import { embed, text, UserError, requirePermission, assertRoleSafe } from '../utils.js';

export const data = command('cargo_botao', 'Crie um botão para escolher um cargo comum de membro.')
  .setDefaultMemberPermissions(P.ManageRoles)
  .addRoleOption((o) =>
    o.setName('cargo').setDescription('Cargo sem poderes de moderação').setRequired(true),
  )
  .addStringOption((o) =>
    o.setName('rotulo').setDescription('Texto do botão').setRequired(true).setMaxLength(50),
  );

export const activity = false;

export async function execute(i, context) {
  const { state } = context;
  const o = i.options;
  requirePermission(i, P.ManageRoles);
  const role = o.getRole('cargo', true),
    me = i.guild.members.me ?? (await i.guild.members.fetchMe());
  if (!me.permissions.has(P.ManageRoles))
    throw new UserError('O bot precisa de Gerenciar cargos para criar botões de cargo.');
  assertRoleSafe(role, i.guild, me);
  if (i.user.id !== i.guild.ownerId && role.position >= i.member.roles.highest.position)
    throw new UserError('Escolha um cargo abaixo do seu.');
  const allowed = (state.data.cargosPermitidos ??= []);
  if (!allowed.includes(role.id)) {
    allowed.push(role.id);
    state.save();
  }
  await i.channel.send({
    embeds: [
      embed(
        '⚔️ Escolha seu cargo',
        `Clique para adicionar ou remover o cargo **${text(role.name)}**.`,
      ),
    ],
    components: [
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`cargo:${role.id}`)
          .setLabel(o.getString('rotulo', true))
          .setStyle(ButtonStyle.Primary),
      ),
    ],
    allowedMentions: { parse: [] },
  });
  return i.editReply(
    '✅ Botão de cargo publicado. Os poderes do cargo são conferidos novamente a cada clique.',
  );
}

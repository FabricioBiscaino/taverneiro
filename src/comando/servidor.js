/**
 * Comando /servidor: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';
import { embed, cut } from '../utils.js';

export const data = command('servidor', 'Conheça as informações da Taverna do Norte.');
export const activity = false;
export async function execute(i) {
  const guild = await i.guild.fetch();
  const channels = await guild.channels.fetch();
  const roles = await guild.roles.fetch();
  const count = (types) => channels.filter((ch) => ch && types.includes(ch.type)).size;
  const created = guild.createdTimestamp
    ? `<t:${Math.floor(guild.createdTimestamp / 1000)}:D>`
    : 'Não informada';
  const card = embed(
    '🏰 Informações do servidor',
    `**${cut(guild.name, 100)}**${guild.description ? '\n' + cut(guild.description, 500) : ''}`,
  )
    .addFields(
      { name: '👑 Responsável', value: `<@${guild.ownerId}>`, inline: true },
      { name: '📅 Criado em', value: created, inline: true },
      {
        name: '👥 Membros',
        value: `${guild.memberCount.toLocaleString('pt-BR')} contas, incluindo bots`,
        inline: true,
      },
      {
        name: '💬 Canais de conversa',
        value: `${count([0])} de texto · ${count([5])} de anúncios · ${count([15])} fóruns`,
        inline: true,
      },
      {
        name: '🎙️ Voz e organização',
        value: `${count([2])} de voz · ${count([13])} palcos · ${count([4])} categorias`,
        inline: true,
      },
      {
        name: '🎖️ Cargos',
        value: String(roles.filter((role) => role.id !== guild.id).size),
        inline: true,
      },
      {
        name: '💎 Impulsos',
        value: `${guild.premiumSubscriptionCount ?? 0} impulsos · nível ${guild.premiumTier ?? 0}`,
        inline: true,
      },
      { name: '🪪 ID do servidor', value: `\`${guild.id}\``, inline: true },
    )
    .setFooter({ text: 'Contagens gerais; tópicos temporários não entram na contagem de canais.' });
  const icon = guild.iconURL({ size: 256 });
  if (icon) card.setThumbnail(icon);
  return i.editReply({ embeds: [card], allowedMentions: { parse: [] } });
}

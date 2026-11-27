/**
 * Comando /anunciar: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command } from '../command-builders.js';
import { embed, UserError, requirePermission } from '../utils.js';

export const data = command('anunciar', 'Publique um anúncio com a identidade da Taverna.')
  .setDefaultMemberPermissions(P.ManageMessages)
  .addStringOption((o) =>
    o.setName('titulo').setDescription('Título do anúncio').setRequired(true).setMaxLength(200),
  )
  .addStringOption((o) =>
    o.setName('texto').setDescription('Conteúdo do anúncio').setRequired(true).setMaxLength(3500),
  );

export const activity = false;

export async function execute(i, context) {
  const { client, configStore } = context;
  const cfg = () => configStore.data;
  const o = i.options;
  requirePermission(i, P.ManageMessages);
  const channel = await client.channels.fetch(cfg().canais.anuncios);
  if (
    !channel?.isTextBased() ||
    channel.guildId !== i.guildId ||
    !channel.permissionsFor(i.member)?.has([P.ViewChannel, P.SendMessages])
  )
    throw new UserError('Você precisa poder visualizar e publicar no canal de anúncios.');
  const message = await channel.send({
    embeds: [embed(`📣 ${o.getString('titulo', true)}`, o.getString('texto', true), 'anuncios')],
    allowedMentions: { parse: [] },
  });
  return i.editReply(`📣 Anúncio publicado: ${message.url}`);
}

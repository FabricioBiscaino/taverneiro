/**
 * Comando /configurar: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command, textChannels } from '../command-builders.js';
import { text, UserError, requirePermission } from '../utils.js';

export const data = command('configurar', 'Defina os canais usados pelo bot.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addChannelOption((o) =>
    o
      .setName('comandos')
      .setDescription('Único canal para comandos e botões do bot')
      .addChannelTypes(ChannelType.GuildText),
  )
  .addChannelOption((o) =>
    o
      .setName('promocoes')
      .setDescription('Canal das ofertas da Steam e Epic Games')
      .addChannelTypes(...textChannels),
  )
  .addChannelOption((o) =>
    o
      .setName('musica')
      .setDescription('Canal para pedidos de música')
      .addChannelTypes(ChannelType.GuildText),
  )
  .addChannelOption((o) =>
    o.setName('voz').setDescription('Mesa do Bardo').addChannelTypes(ChannelType.GuildVoice),
  )
  .addChannelOption((o) =>
    o
      .setName('boas_vindas')
      .setDescription('Canal de boas-vindas')
      .addChannelTypes(...textChannels),
  )
  .addChannelOption((o) =>
    o
      .setName('despedidas')
      .setDescription('Canal dos avisos de saída')
      .addChannelTypes(...textChannels),
  );

export const activity = false;

export async function execute(i, context) {
  const { configStore, services } = context;
  const { community } = services;
  const cfg = () => configStore.data;
  const o = i.options;
  requirePermission(i, P.ManageGuild);
  if (o.getChannel('auditoria'))
    throw new UserError('A auditoria só pode ser configurada pelo painel do Taverneiro.');
  const keys = {
    comandos: 'comandos',
    promocoes: 'promocoes',
    musica: 'musica',
    voz: 'vozMusica',
    boas_vindas: 'boasVindas',
    despedidas: 'despedidas',
  };
  const nextChannels = { ...cfg().canais };
  for (const [option, key] of Object.entries(keys)) {
    const channel = o.getChannel(option);
    if (channel) {
      if (channel.guildId !== i.guildId || !channel.permissionsFor(i.member)?.has(P.ViewChannel))
        throw new UserError('Escolha um canal deste servidor que você consiga visualizar.');
      nextChannels[key] = channel.id;
    }
  }
  cfg().canais = nextChannels;
  configStore.save();
  const auditOk = await community
    .audit(
      'Canais do bot configurados',
      `Responsável: ${text(i.user.tag)}\nConfiguração atualizada por /configurar.`,
    )
    .then(() => true)
    .catch(() => false);
  return i.editReply(
    `✅ Canais salvos. Use /status para conferir.${auditOk ? '' : ' Não consegui enviar o registro de auditoria; confira o acesso do bot ao canal privado.'}`,
  );
}

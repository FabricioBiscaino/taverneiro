/**
 * Comando /xp: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { command } from '../command-builders.js';
import { requirePermission } from '../utils.js';

export const data = command('xp', 'Equipe: configure a jornada de XP da Taverna.')
  .setDefaultMemberPermissions(P.ManageGuild)
  .addSubcommand((s) =>
    s
      .setName('configurar')
      .setDescription('Ative o XP e escolha o canal do quadro de honra.')
      .addBooleanOption((o) => o.setName('ativo').setDescription('Ativar ou pausar o ganho de XP'))
      .addChannelOption((o) =>
        o
          .setName('ranking')
          .setDescription('Canal público para as imagens do ranking')
          .addChannelTypes(ChannelType.GuildText),
      )
      .addChannelOption((o) =>
        o
          .setName('sala')
          .setDescription('Adicionar ou remover uma sala que gera XP de texto')
          .addChannelTypes(ChannelType.GuildText, ChannelType.GuildForum),
      )
      .addBooleanOption((o) =>
        o.setName('remover_sala').setDescription('Remover a sala escolhida da lista de XP'),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('cargos')
      .setDescription('Prepare 11 títulos: inicial no nível 1 e demais a cada 15 níveis.'),
  )
  .addSubcommand((s) =>
    s.setName('painel').setDescription('Atualize agora o painel automático de ranking.'),
  );

export const activity = false;

export async function execute(i, context) {
  const { configStore, services } = context;
  const { xp } = services;
  const cfg = () => configStore.data;
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  requirePermission(i, P.ManageGuild);
  if (sub === 'cargos') {
    requirePermission(i, P.ManageRoles);
    return i.editReply(
      `✅ Títulos de XP preparados:\n${await xp.prepareRoles(i.guild)}\nO título mais alto conquistado será atribuído automaticamente. Nenhum título dá poderes de moderação.`,
    );
  }
  if (sub === 'painel') {
    const result = await xp.publish(true);
    if (result.desativado)
      return i.editReply(
        'A publicação do ranking está desativada no painel do Taverneiro. O progresso continua salvo.',
      );
    return i.editReply(
      result.semCanal
        ? 'Crie um canal de texto público para o ranking e selecione-o com /xp configurar ranking.'
        : `🏆 Painel atualizado: ${result.url}`,
    );
  }
  const result = await xp.configure({
    ativo: o.getBoolean('ativo'),
    channel: o.getChannel('ranking'),
    textChannel: o.getChannel('sala'),
    removeText: o.getBoolean('remover_sala'),
    member: i.member,
  });
  return i.editReply(
    `✅ XP ${cfg().xp.ativo ? 'ativado' : 'pausado'}. O progresso permanece salvo.${cfg().canais.ranking ? ` Quadro em <#${cfg().canais.ranking}>.` : ' Escolha o canal do ranking com /xp configurar ranking.'}${result?.url ? `\nPainel: ${result.url}` : ''}\nCanais de texto que geram XP: ${
      cfg()
        .xp.canaisTexto.map((id) => `<#${id}>`)
        .join(', ') || 'nenhum'
    }.`,
  );
}

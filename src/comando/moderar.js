/**
 * Comando /moderar: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { command, textChannels, reason, user } from '../command-builders.js';
import {
  embed,
  text,
  UserError,
  requirePermission,
  assertTarget,
  permissionName,
} from '../utils.js';
import { userInfo, auditText } from '../audit-format.js';
import { recordCase } from '../store.js';

export const data = command('moderar', 'Ferramentas da Guarda para cuidar da Taverna.')
  .setDefaultMemberPermissions(P.ModerateMembers)
  .addSubcommand((s) =>
    s
      .setName('limpar')
      .setDescription('Apague mensagens recentes do canal escolhido.')
      .addIntegerOption((o) =>
        o
          .setName('quantidade')
          .setDescription('Entre 1 e 100; até 14 dias')
          .setMinValue(1)
          .setMaxValue(100)
          .setRequired(true),
      )
      .addChannelOption((o) =>
        o
          .setName('canal')
          .setDescription('Canal da limpeza; padrão: canal de comandos')
          .addChannelTypes(...textChannels),
      ),
  )
  .addSubcommand((s) =>
    s
      .setName('silenciar')
      .setDescription('Aplique um tempo de espera.')
      .addUserOption(user)
      .addIntegerOption((o) =>
        o
          .setName('minutos')
          .setDescription('Duração de 1 minuto a 28 dias')
          .setMinValue(1)
          .setMaxValue(40320)
          .setRequired(true),
      )
      .addStringOption(reason),
  )
  .addSubcommand((s) =>
    s
      .setName('liberar')
      .setDescription('Remova um tempo de espera.')
      .addUserOption(user)
      .addStringOption(reason),
  )
  .addSubcommand((s) =>
    s
      .setName('expulsar')
      .setDescription('Remova um membro do servidor.')
      .addUserOption(user)
      .addStringOption(reason),
  )
  .addSubcommand((s) =>
    s
      .setName('banir')
      .setDescription('Bana um membro do servidor.')
      .addUserOption(user)
      .addStringOption(reason),
  )
  .addSubcommand((s) =>
    s
      .setName('avisar')
      .setDescription('Registre uma advertência.')
      .addUserOption(user)
      .addStringOption(reason),
  )
  .addSubcommand((s) =>
    s
      .setName('historico')
      .setDescription('Consulte advertências e ações registradas.')
      .addUserOption(user),
  );

export const activity = false;

export async function execute(i, context) {
  const { state, services } = context;
  const { community } = services;
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const permission = {
    limpar: P.ManageMessages,
    silenciar: P.ModerateMembers,
    liberar: P.ModerateMembers,
    expulsar: P.KickMembers,
    banir: P.BanMembers,
    avisar: P.ModerateMembers,
    historico: P.ModerateMembers,
  }[sub];
  requirePermission(i, permission);
  if (sub === 'limpar') {
    const targetChannel = o.getChannel('canal') ?? i.channel;
    if (
      targetChannel.guildId !== i.guildId ||
      !targetChannel.isTextBased() ||
      typeof targetChannel.bulkDelete !== 'function'
    )
      throw new UserError('Escolha um canal de texto deste servidor.');
    if (!targetChannel.permissionsFor(i.member)?.has([P.ViewChannel, P.ManageMessages]))
      throw new UserError(
        `Você precisa poder visualizar e gerenciar mensagens no canal escolhido: <#${targetChannel.id}>. Confira suas permissões nesse canal e na categoria.`,
      );
    const me = i.guild.members.me ?? (await i.guild.members.fetchMe());
    if (
      !targetChannel
        .permissionsFor(me)
        ?.has([P.ViewChannel, P.ManageMessages, P.ReadMessageHistory])
    )
      throw new UserError(
        `O bot precisa de Ver canal, Gerenciar mensagens e Ver histórico no canal escolhido: <#${targetChannel.id}>. Confira as regras do canal e da categoria para o Taverneiro.`,
      );
    const count = o.getInteger('quantidade', true);
    // Consulta o estado atual no Discord e exclui apenas mensagens explicitamente não fixadas.
    // Não amplia a janela para mensagens mais antigas quando encontra uma fixada.
    const recent = await targetChannel.messages.fetch({ limit: count, cache: false });
    const candidates = recent.filter((message) => message.pinned === false);
    if (!candidates.size)
      return i.editReply(
        '🧹 Nenhuma mensagem foi removida. As mensagens fixadas foram preservadas.',
      );
    const deleted = await targetChannel.bulkDelete(candidates, true);
    let entry;
    try {
      entry = recordCase(state, {
        acao: 'limpar',
        canal: targetChannel.id,
        responsavel: i.user.id,
        quantidade: deleted.size,
      });
    } catch {
      return i.editReply(
        `🧹 ${deleted.size} mensagem(ns) removida(s), mas o registro local falhou. Não repita a limpeza; consulte a auditoria nativa do Discord.`,
      );
    }
    const auditOk = await community
      .audit(
        `Caso #${entry.numero} • limpeza`,
        `${deleted.size} mensagem(ns) removida(s) de <#${targetChannel.id}> por ${text(i.user.tag)}.`,
        [],
        { channelId: targetChannel.id, channel: targetChannel },
      )
      .then(() => true)
      .catch(() => false);
    return i.editReply(
      `🧹 ${deleted.size} mensagem(ns) recente(s) removida(s) de <#${targetChannel.id}>. Mensagens fixadas e mensagens com mais de 14 dias foram preservadas.${auditOk ? '' : ' O registro local foi salvo, mas a entrega na auditoria falhou.'}`,
    );
  }
  const user = o.getUser('membro', true);
  if (sub === 'historico') {
    const cases = (state.data.casos ?? []).filter((c) => c.membro === user.id).slice(-10);
    return i.editReply({
      embeds: [
        embed(
          `📒 Histórico de ${text(user.username)}`,
          cases
            .map(
              (c) =>
                `**#${c.numero} • ${c.acao}**\n${text(c.motivo)}\n<t:${Math.floor(Date.parse(c.data) / 1000)}:f>`,
            )
            .join('\n\n') || 'Nenhum registro local para este membro.',
        ),
      ],
    });
  }
  const member = await i.guild.members.fetch(user.id).catch((error) => {
      if (error.code === 10007) return null;
      throw error;
    }),
    me = i.guild.members.me ?? (await i.guild.members.fetchMe());
  assertTarget(i, member, me);
  const motivo = o.getString('motivo', true),
    reason = `${i.user.tag}: ${motivo}`.slice(0, 450);
  if (sub !== 'avisar' && !me.permissions.has(permission))
    throw new UserError(
      `Para /moderar ${sub} no membro <@${user.id}>, ative ${permissionName(permission)} no cargo do Taverneiro. O cargo do bot também precisa ficar acima do cargo desse membro.`,
    );
  if (sub === 'silenciar' || sub === 'liberar') {
    if (!member.moderatable)
      throw new UserError('Não posso aplicar tempo de espera neste membro. Confira a hierarquia.');
    await member.timeout(sub === 'liberar' ? null : o.getInteger('minutos', true) * 60000, reason);
  }
  if (sub === 'expulsar') {
    if (!member.kickable)
      throw new UserError('Não posso expulsar esse membro. Confira a hierarquia.');
    await member.kick(reason);
  }
  if (sub === 'banir') {
    if (!member.bannable) throw new UserError('Não posso banir esse membro. Confira a hierarquia.');
    await member.ban({ reason, deleteMessageSeconds: 0 });
  }
  let entry;
  try {
    entry = recordCase(state, { acao: sub, membro: user.id, responsavel: i.user.id, motivo });
  } catch {
    return i.editReply(
      `Ação **${sub}** aplicada, mas não consegui salvar o histórico local. Não repita a ação; consulte a auditoria nativa do Discord.`,
    );
  }
  const actionNames = {
    avisar: 'Advertência registrada',
    silenciar: 'Tempo de espera aplicado',
    liberar: 'Tempo de espera removido',
    expulsar: 'Membro expulso',
    banir: 'Membro banido',
  };
  const fields = [
    { name: '👤 Responsável', value: userInfo(i.user), inline: true },
    { name: '🎯 Membro afetado', value: userInfo(user), inline: true },
    { name: '📝 Motivo', value: auditText(motivo) },
    { name: 'Referência', value: `Caso #${entry.numero} • solicitado em <#${i.channelId}>` },
  ];
  if (sub === 'silenciar')
    fields.push({ name: '⏳ Duração', value: `${o.getInteger('minutos', true)} minutos` });
  const auditOk = await community
    .audit(
      `Caso #${entry.numero} • ${actionNames[sub]}`,
      'Ação concluída pelo Taverneiro a pedido de um membro autorizado da equipe.',
      fields,
    )
    .then(() => true)
    .catch(() => false);
  if (sub === 'avisar')
    await user
      .send({
        embeds: [
          embed(
            '🛡️ Recado da Guarda da Taverna',
            `Você recebeu uma advertência na Taverna do Norte.\n\nMotivo: ${text(motivo)}\nCaso #${entry.numero}. Se precisar conversar, procure a equipe.`,
          ),
        ],
      })
      .catch(() => {});
  return i.editReply(
    `✅ Ação **${sub}** concluída. Caso #${entry.numero} registrado.${auditOk ? '' : ' A entrega ao canal de auditoria falhou; confira o acesso do bot.'}`,
  );
}

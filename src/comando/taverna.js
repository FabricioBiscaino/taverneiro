/**
 * Comando /taverna: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { cmd, sub, bool } from '../command-builders.js';
import { ensure } from '../activities-core.js';
import { ACTIVITY_CHANNELS } from '../activity-channels.js';
import { isCommandEnabled, activityCommandEnabled } from '../command-visibility.js';
import { discordAction } from '../command-errors.js';

export const data = cmd(
  'taverna',
  'Equipe: prepare os canais e os módulos de participação.',
).setDefaultMemberPermissions(P.ManageGuild);
sub(data, 'preparar', 'Crie os canais de participação e o painel de atendimento.');
sub(data, 'canal', 'Escolha o destino de um módulo.', (s) =>
  s
    .addStringOption((o) =>
      o
        .setName('modulo')
        .setDescription('Recurso da comunidade')
        .setRequired(true)
        .addChoices(...Object.keys(ACTIVITY_CHANNELS).map((value) => ({ name: value, value }))),
    )
    .addChannelOption((o) =>
      o
        .setName('canal')
        .setDescription('Canal público de texto deste servidor')
        .addChannelTypes(ChannelType.GuildText)
        .setRequired(true),
    ),
);
sub(data, 'equipe', 'Defina quem pode acessar atendimentos privados.', (s) =>
  bool(
    s.addRoleOption((o) =>
      o
        .setName('cargo')
        .setDescription('Cargo da equipe, com poderes de moderação')
        .setRequired(true),
    ),
    'remover',
    'Retirar este cargo dos próximos atendimentos',
  ),
);
sub(data, 'configurar', 'Ative ou pause os módulos e as votações semanais.', (s) =>
  bool(
    bool(s, 'ativo', 'Ativar os módulos de participação'),
    'destaques_automaticos',
    'Abrir votação semanal na sexta-feira às 18h',
  ),
);

export const activity = true;

export async function prepare(s, i) {
  s.manager(i);
  const me = i.guild.members.me ?? (await i.guild.members.fetchMe());
  ensure(
    me.permissions.has(P.ManageChannels),
    'Para preparar canais, permita Gerenciar canais ao Taverneiro ou selecione canais existentes com /taverna canal.',
  );
  const channels = await i.guild.channels.fetch(),
    created = [];
  for (const [key, name] of Object.entries(ACTIVITY_CHANNELS)) {
    if (!activityCommandEnabled(s.config, key)) continue;
    if (s.cfg.canais[key]) {
      const existing = channels.get(s.cfg.canais[key]);
      if (existing?.type === ChannelType.GuildText) {
        await s.channel(key, i.guild);
        continue;
      }
      // Um destino antigo pode ter virado fórum: mantém esse canal e cria um texto compatível.
    }
    let channel = channels.find(
      (ch) =>
        ch?.name === name &&
        ch.type === ChannelType.GuildText &&
        ch.permissionsFor(i.guild.roles.everyone)?.has(P.ViewChannel),
    );
    if (!channel)
      channel = await discordAction(
        {
          action: 'criar o canal de participação',
          channelName: name,
          permissions: ['Gerenciar canais', 'Gerenciar cargos para definir permissões'],
          hint: 'Confira se o Taverneiro pode definir as regras de tópicos, comandos e anexos utilizadas na preparação.',
        },
        () =>
          i.guild.channels.create({
            name,
            type: ChannelType.GuildText,
            permissionOverwrites: [
              {
                id: i.guildId,
                allow: [P.ViewChannel, P.ReadMessageHistory],
                deny: [
                  P.SendMessages,
                  P.SendMessagesInThreads,
                  P.CreatePublicThreads,
                  P.CreatePrivateThreads,
                  P.UseApplicationCommands,
                ],
              },
              {
                id: s.client.user.id,
                allow: [
                  P.ViewChannel,
                  P.SendMessages,
                  P.EmbedLinks,
                  P.AttachFiles,
                  P.ReadMessageHistory,
                  P.PinMessages,
                ],
              },
            ],
            reason: 'Canais dos módulos de participação solicitados pela equipe',
          }),
      );
    s.cfg.canais[key] = channel.id;
    s.configStore.save();
    created.push(`<#${channel.id}>`);
  }
  const panel = isCommandEnabled(s.config, 'atendimento')
    ? await s.ticketPanel(i)
    : s.reply('Atendimentos desativados no painel.');
  if (isCommandEnabled(s.config, 'aniversario')) {
    let birthdayHelp = Object.values(s.data.registros).find(
      (r) => r.tipo === 'instrucoes' && r.canal === s.cfg.canais.aniversarios,
    );
    birthdayHelp ??= s.record('instrucoes', {
      criador: i.user.id,
      canal: s.cfg.canais.aniversarios,
      titulo: '🎂 Celebrações da Taverna',
      descricao:
        'Quer receber uma homenagem? Na central de comandos, use /aniversario cadastrar e informe somente dia e mês. A participação é voluntária; você pode consultar ou remover seu cadastro a qualquer momento. As homenagens são enviadas às 10h de Brasília, por padrão.',
    });
    await s.publish(birthdayHelp, 'aniversarios');
  }
  return s.reply(
    `✅ Destinos preparados${created.length ? ': ' + created.join(', ') : '; canais existentes preservados'}.\n${panel.content}\n${s.cfg.cargosEquipe.length ? 'Equipe dos atendimentos configurada.' : 'Antes de abrir atendimentos, use /taverna equipe cargo:@cargo-da-equipe.'}`,
  );
}

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  s.manager(i);
  if (sub === 'preparar') return prepare(s, i);
  if (sub === 'canal') {
    const key = o.getString('modulo', true),
      channel = o.getChannel('canal', true),
      me = i.guild.members.me ?? (await i.guild.members.fetchMe());
    ensure(
      Object.hasOwn(ACTIVITY_CHANNELS, key) &&
        channel.guildId === i.guildId &&
        channel.type === ChannelType.GuildText &&
        channel.permissionsFor(i.member)?.has(P.ViewChannel) &&
        channel.permissionsFor(i.guild.roles.everyone)?.has(P.ViewChannel) &&
        channel
          .permissionsFor(me)
          ?.has([P.ViewChannel, P.SendMessages, P.EmbedLinks, P.ReadMessageHistory]),
      'Escolha um canal público deste servidor, acessível para você e para o Taverneiro.',
    );
    s.cfg.canais[key] = channel.id;
    s.configStore.save();
    return s.reply(
      `✅ ${key}: <#${channel.id}>. Cartões já publicados permanecem nos destinos originais.`,
    );
  }
  if (sub === 'equipe') {
    const role = o.getRole('cargo', true);
    if (o.getBoolean('remover'))
      s.cfg.cargosEquipe = s.cfg.cargosEquipe.filter((id) => id !== role.id);
    else {
      ensure(
        role.guild.id === i.guildId &&
          role.id !== i.guildId &&
          !role.managed &&
          role.permissions.any([
            P.Administrator,
            P.ManageGuild,
            P.ModerateMembers,
            P.ManageMessages,
          ]),
        'Escolha um cargo real da equipe, com permissões de moderação.',
      );
      ensure(
        i.user.id === i.guild.ownerId || role.position < i.member.roles.highest.position,
        'Escolha um cargo abaixo do seu.',
      );
      s.cfg.cargosEquipe = [...new Set([...s.cfg.cargosEquipe, role.id])];
    }
    s.configStore.save();
    return s.reply(
      '✅ Equipe atualizada para os próximos atendimentos. Atendimentos já abertos mantêm a equipe registrada na abertura.',
    );
  }
  if (o.getBoolean('ativo') != null) s.cfg.ativo = o.getBoolean('ativo');
  if (o.getBoolean('destaques_automaticos') != null)
    s.cfg.destaquesAutomaticos = o.getBoolean('destaques_automaticos');
  s.configStore.save();
  return s.reply('✅ Preferências dos módulos salvas.');
}

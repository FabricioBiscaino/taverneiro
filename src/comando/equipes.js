/**
 * Comando /equipes: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P, ChannelType } from 'discord.js';
import { cmd } from '../command-builders.js';
import { splitTeams, ensure, keyFor } from '../activities-core.js';
import { mention } from '../activities-cards.js';

export const data = cmd('equipes', 'Divida os humanos da sua sala de voz em equipes.')
  .addIntegerOption((o) =>
    o
      .setName('quantidade')
      .setDescription('Número de equipes')
      .setRequired(true)
      .setMinValue(2)
      .setMaxValue(8),
  )
  .addBooleanOption((o) =>
    o.setName('equilibrar').setDescription('Usar habilidades declaradas pelos jogadores'),
  )
  .addStringOption((o) =>
    o.setName('jogo').setDescription('Jogo usado para consultar as habilidades').setMaxLength(100),
  );

export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const member = await s.member(i),
    voice = member.voice.channel;
  ensure(
    voice?.type === ChannelType.GuildVoice && voice.id !== i.guild.afkChannelId,
    'Entre em uma sala pública de voz para formar equipes.',
  );
  ensure(
    voice.permissionsFor(i.guild.roles.everyone)?.has(P.ViewChannel),
    'Use uma sala de voz pública.',
  );
  const game = o.getString('jogo'),
    balanced = o.getBoolean('equilibrar') ?? false;
  ensure(
    !balanced || game,
    'Informe o jogo para usar as habilidades declaradas com /perfil habilidade.',
  );
  const players = [...voice.members.values()]
    .filter((m) => !m.user.bot && !m.pending && !m.isCommunicationDisabled?.())
    .map((m) => ({
      id: m.id,
      habilidade: s.data.perfis[m.id]?.habilidades?.['jogo:' + keyFor(game ?? '')] ?? 3,
    }));
  const teams = splitTeams(players, o.getInteger('quantidade', true), balanced);
  const posted = await i.channel.send(
    s.view(
      '🔀 Equipes da Taverna',
      `**Método de divisão:** ${balanced ? 'Equilíbrio por habilidade informada pelos jogadores. Para quem não cadastrou uma habilidade, é usado o nível 3 de 5.' : 'Sorteio aleatório dos participantes.'}\n\n` +
        teams
          .map(
            (t, idx) =>
              `**Equipe ${idx + 1}**${balanced ? ` • habilidade total: ${t.soma}` : ''}\n${t.pessoas.map((p) => mention(p.id)).join(', ')}`,
          )
          .join('\n\n'),
    ),
  );
  return s.reply(`🔀 Equipes publicadas: ${posted.url}`);
}

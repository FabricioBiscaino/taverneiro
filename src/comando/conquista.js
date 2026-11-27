/**
 * Comando /conquista: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, member } from '../command-builders.js';
import { ensure, ACHIEVEMENTS } from '../activities-core.js';
import { plain, mention, stamp } from '../activities-cards.js';
import { UserError } from '../utils.js';

export const data = cmd('conquista', 'Abra o Livro de Conquistas dos aventureiros.');
sub(data, 'ver', 'Veja as conquistas honorárias de um membro.', (s) => member(s, 'membro', false));
for (const action of ['conceder', 'revogar'])
  sub(data, action, `Equipe: ${action} uma conquista com motivo.`, (s) =>
    str(
      member(s).addStringOption((o) =>
        o
          .setName('conquista')
          .setDescription('Conquista honorária')
          .setRequired(true)
          .addChoices(
            ...Object.entries(ACHIEVEMENTS).map(([value, a]) => ({ name: a.nome, value })),
          ),
      ),
      'motivo',
      'Motivo verificado pela equipe',
      true,
      300,
    ),
  );

sub(data, 'personalizada', 'Equipe: conceda uma conquista manual do painel.', (s) =>
  str(member(s), 'titulo', 'Identificador da conquista manual no painel', true, 29),
);
export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  const user = o.getUser('membro') ?? i.user;
  ensure(!user.bot, 'Escolha uma pessoa da Taverna.');
  await i.guild.members.fetch(user.id).catch((error) => {
    if ([10007, 10013].includes(error.code))
      throw new UserError(
        `O membro <@${user.id}> não foi encontrado. Confira se ele ainda participa do servidor e selecione-o novamente.`,
      );
    throw error;
  });
  if (sub === 'ver')
    return s.view(
      `📜 Conquistas de ${plain(user.username)}`,
      Object.entries(s.data.conquistas[user.id] ?? {})
        .map(
          ([key, value]) =>
            `${value.modelo?.emoji ?? ACHIEVEMENTS[key]?.emoji ?? '🏅'} **${plain(value.modelo?.nome ?? ACHIEVEMENTS[key]?.nome ?? key)}**\n${plain(value.modelo?.descricao ?? ACHIEVEMENTS[key]?.descricao ?? '')}\n**Conquistada em:** ${stamp(value.data)}`,
        )
        .join('\n\n') || 'Este aventureiro ainda não registrou conquistas.',
    );
  s.staff(i);
  const type = o.getString('conquista', true),
    reason = o.getString('motivo', true);
  ensure(ACHIEVEMENTS[type], 'Conquista desconhecida.');
  if (sub === 'conceder') s.achievement(user.id, type, i.user.id);
  else if (s.data.conquistas[user.id]) delete s.data.conquistas[user.id][type];
  s.save();
  await s.services.community
    ?.audit(
      'Livro de Conquistas atualizado',
      `${mention(i.user.id)}: ${sub} ${plain(ACHIEVEMENTS[type].nome)} para ${mention(user.id)}.\nMotivo: ${plain(reason)}`,
    )
    .catch(() => {});
  return s.reply('📜 Livro de Conquistas atualizado. Os títulos são honorários.');
}

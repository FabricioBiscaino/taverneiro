/**
 * Comando /perfil: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { cmd, sub, str, num, bool, member } from '../command-builders.js';
import { ensure, short, keyFor, ACHIEVEMENTS } from '../activities-core.js';
import { plain, mention } from '../activities-cards.js';
import { XP_ROLES, levelFor } from '../xp.js';
import { availabilityText } from '../feature-extensions.js';

export const data = cmd('perfil', 'Monte seu Perfil do Aventureiro e encontre companhia.');
sub(data, 'definir', 'Edite seu perfil; divulgação é opcional.', (s) =>
  bool(
    bool(
      str(
        str(
          str(s, 'jogos', 'Jogos favoritos separados por ponto e vírgula', true, 400),
          'horarios',
          'Quando costuma jogar',
          false,
        ),
        'estilo',
        'Casual, competitivo, cooperativo ou sua preferência',
        false,
      ),
      'microfone',
      'Costuma usar microfone',
    ),
    'publico',
    'Permitir consulta por outros membros e aparecer nas buscas',
  ),
);
sub(data, 'ver', 'Consulte seu perfil ou um perfil compartilhado.', (s) =>
  member(s, 'membro', false),
);
sub(data, 'buscar', 'Encontre perfis públicos pelo jogo.', (s) =>
  str(s, 'jogo', 'Nome do jogo', true, 100),
);
sub(data, 'habilidade', 'Informe sua habilidade em um jogo para equilibrar equipes.', (s) =>
  num(
    str(s, 'jogo', 'Nome do jogo', true, 100),
    'nivel',
    '1 iniciante, 2 básico, 3 intermediário, 4 avançado, 5 experiente',
    1,
    5,
  ),
);
sub(data, 'remover', 'Apague seu perfil e suas habilidades declaradas.');

sub(data, 'disponibilidade', 'Cadastre disponibilidade semanal de Brasília.', (s) =>
  str(
    str(
      str(s, 'dias', '1 segunda até 7 domingo, separados por vírgula', true, 30),
      'inicio',
      'HH:MM',
      true,
      5,
    ),
    'fim',
    'HH:MM',
    true,
    5,
  ),
);
sub(data, 'compativeis', 'Encontre perfis públicos com preferências em comum.', (s) =>
  str(s, 'jogo', 'Game desejado', true, 100),
);
export const activity = true;

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  if (sub === 'remover') {
    delete s.data.perfis[i.user.id];
    s.save();
    return s.reply(
      '✅ Seu perfil e suas habilidades declaradas foram apagados. XP e conquistas são consultados separadamente.',
    );
  }
  if (sub === 'definir') {
    const games = o
      .getString('jogos', true)
      .split(';')
      .map((g) => short(g, 1, 100));
    ensure(
      games.length >= 1 && games.length <= 15,
      'Cadastre até 15 jogos, separados por ponto e vírgula.',
    );
    const p = (s.data.perfis[i.user.id] ??= { habilidades: {}, publico: false });
    p.jogos = [...new Set(games)];
    for (const [field, get] of [
      ['horarios', 'getString'],
      ['estilo', 'getString'],
      ['microfone', 'getBoolean'],
      ['publico', 'getBoolean'],
    ]) {
      const value = o[get](field);
      if (value != null) p[field] = value;
    }
    p.atualizado = s.now();
    s.save();
    return s.reply(
      `🎮 Perfil salvo. Visibilidade: **${p.publico ? 'compartilhado com a comunidade' : 'somente você'}**.`,
    );
  }
  if (sub === 'habilidade') {
    const p = (s.data.perfis[i.user.id] ??= { habilidades: {}, publico: false, jogos: [] });
    p.habilidades ??= {};
    ensure(
      Object.keys(p.habilidades).length < 30 ||
        Object.hasOwn(p.habilidades, 'jogo:' + keyFor(o.getString('jogo', true))),
      'Você já informou habilidade para 30 jogos.',
    );
    p.habilidades['jogo:' + keyFor(o.getString('jogo', true))] = o.getInteger('nivel', true);
    s.save();
    return s.reply('🎮 Habilidade declarada salva para o equilíbrio de equipes desse jogo.');
  }
  if (sub === 'buscar') {
    const game = keyFor(o.getString('jogo', true)),
      rows = [];
    for (const [id, profile] of Object.entries(s.data.perfis))
      if (profile.publico && profile.jogos?.some((g) => keyFor(g).includes(game))) {
        const member = await i.guild.members.fetch(id).catch((error) => {
          if (error.code === 10007) return null;
          throw error;
        });
        if (member && !member.pending)
          rows.push(
            `${mention(id)} • ${plain(availabilityText(profile))} • ${plain(profile.estilo || 'Estilo a combinar')}`,
          );
        if (rows.length >= 15) break;
      }
    return s.view(
      '🎮 Encontre companhia para jogar',
      rows.join('\n\n') ||
        'Nenhum perfil compartilhado foi encontrado para este jogo. Tente outra busca ou cadastre suas preferências com `/perfil definir`.',
    );
  }
  const user = o.getUser('membro') ?? i.user;
  ensure(!user.bot, 'Escolha uma pessoa da Taverna.');
  await i.guild.members.fetch(user.id);
  const profile = s.data.perfis[user.id];
  ensure(
    profile && (user.id === i.user.id || profile.publico),
    'Este membro ainda não compartilhou um perfil.',
  );
  const xp = s.services.xp?.engine.store.data.membros[user.id]?.total ?? 0,
    title =
      XP_ROLES.filter((r) => r.nivel <= levelFor(xp)).at(-1)?.nome ?? 'Ainda sem título de XP';
  const achievements = Object.entries(s.data.conquistas[user.id] ?? {}).map(
    ([id, v]) =>
      `${plain(v.modelo?.emoji ?? ACHIEVEMENTS[id]?.emoji ?? '🏅')} ${plain(v.modelo?.nome ?? ACHIEVEMENTS[id]?.nome ?? id)}`,
  );
  return s.view(
    `🎮 Perfil de ${plain(user.username)}`,
    `**Jogos favoritos**\n${profile.jogos?.map(plain).join(', ') || 'Não informados'}\n\n**Disponibilidade:** ${plain(availabilityText(profile))}\n**Estilo de partida:** ${plain(profile.estilo || 'A combinar')}\n**Usa microfone:** ${profile.microfone == null ? 'Não informado' : profile.microfone ? 'Sim' : 'Não'}\n**Visibilidade do perfil:** ${profile.publico ? 'Compartilhado com a comunidade' : 'Pessoal'}\n\n**Progresso na comunidade**\nNível de XP: **${levelFor(xp)}**\nTítulo: **${title}**\n\n**Conquistas**\n${achievements.join('\n') || 'Nenhuma conquista registrada até o momento.'}`,
  );
}

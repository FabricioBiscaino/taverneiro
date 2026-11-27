import { nextPublicCode, publicCode } from '../activity-codes.js';
/**
 * Comando /playlist: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { playlistPermission } from '../feature-extensions.js';
import { cmd, sub, str, num, member, code, bool } from '../command-builders.js';
import { ensure, shuffled, nextId } from '../activities-core.js';
import { plain, mention } from '../activities-cards.js';
import { isCommandEnabled } from '../command-visibility.js';
import { deletePlaylist } from '../playlist-publications.js';

export const data = cmd('playlist', 'Salve e reutilize suas listas da Mesa do Bardo.');
sub(data, 'criar', 'Crie uma lista pessoal de músicas.', (s) =>
  str(s, 'nome', 'Nome da playlist', true, 80),
);
sub(data, 'adicionar', 'Guarde uma música na sua playlist.', (s) =>
  str(code(s), 'busca', 'Nome, vídeo público do YouTube ou anexo de áudio Discord', true, 500),
);
for (const action of ['ver', 'tocar', 'excluir', 'embaralhar'])
  sub(
    data,
    action,
    `${action === 'tocar' ? 'Toque' : action === 'ver' ? 'Consulte' : action === 'excluir' ? 'Exclua' : 'Embaralhe'} uma playlist salva.`,
    code,
  );
sub(data, 'listar', 'Veja suas listas ou listas compartilhadas.', (s) =>
  member(s, 'membro', false),
);
sub(data, 'remover', 'Retire uma música da sua lista.', (s) =>
  num(code(s), 'posicao', 'Número da música', 1, 50),
);
sub(data, 'reordenar', 'Mova uma música dentro da sua lista.', (s) =>
  num(num(code(s), 'origem', 'Posição atual', 1, 50), 'destino', 'Nova posição', 1, 50),
);
sub(data, 'compartilhar', 'Publique ou retire sua lista das consultas públicas.', (s) =>
  code(s).addBooleanOption((o) =>
    o
      .setName('publico')
      .setDescription('Compartilhar esta lista com a comunidade')
      .setRequired(true),
  ),
);

sub(data, 'colaborar', 'Autor: convide um colaborador com permissões.', (s) =>
  bool(
    bool(
      bool(member(code(s)), 'adicionar', 'Pode adicionar músicas'),
      'reorganizar',
      'Pode reordenar e embaralhar',
    ),
    'remover',
    'Pode remover faixas',
  ),
);
sub(data, 'revogar_colaborador', 'Autor: revogue colaboração e convites anteriores.', (s) =>
  member(code(s)),
);
export const activity = true;

function visiblePlaylist(s, id, user) {
  ensure(/^[1-9]\d{0,8}$/.test(String(id)), 'Confira o código da playlist.');
  const list = s.data.playlists[id];
  ensure(
    list && (list.criador === user || list.publico || list.colaboradores?.[user]),
    'Playlist não encontrada ou não compartilhada.',
  );
  return list;
}

export async function execute(i, s) {
  const o = i.options;
  const sub = i.options.getSubcommand(false);
  const extension = await s.upgrades?.features.command(i);
  if (extension !== undefined) return extension;
  if (sub === 'criar') {
    s.quota(s.data.playlists, i.user.id, 15);
    const id = nextId(s.data);
    s.data.playlists[id] = {
      id,
      codigo: nextPublicCode(s.data, 'playlist'),
      criador: i.user.id,
      titulo: o.getString('nome', true),
      publico: false,
      faixas: [],
      criado: s.now(),
    };
    s.save();
    return s.reply(
      `🎶 Playlist #${publicCode(s.data.playlists[id])} criada. Use /playlist adicionar codigo:${publicCode(s.data.playlists[id])} busca:nome ou link.`,
    );
  }
  if (sub === 'listar') {
    const user = o.getUser('membro') ?? i.user;
    return s.view(
      '🎶 Playlists da Taverna',
      Object.values(s.data.playlists)
        .filter((r) => r.criador === user.id && (r.publico || user.id === i.user.id))
        .map(
          (r) =>
            `**${plain(r.titulo)}**\n**Código da playlist:** ${publicCode(r)} • **Músicas:** ${r.faixas.length}\n**Situação:** ${r.exclusaoPendente ? 'exclusão pendente' : r.publico ? 'compartilhada com a comunidade' : 'pessoal'}`,
        )
        .join('\n\n') ||
        'Nenhuma playlist disponível nesta consulta. Para criar a sua, use `/playlist criar`.',
    );
  }
  const id = o.getString('codigo', true),
    list = visiblePlaylist(s, id, i.user.id);
  ensure(
    !list.exclusaoPendente || sub === 'excluir',
    `Esta playlist está com exclusão pendente. Use /playlist excluir codigo:${publicCode(s.data.playlists[id])} para tentar novamente.`,
  );
  if (sub === 'ver')
    return s.view(
      `🎶 ${plain(list.titulo)}`,
      `**Criada por:** ${mention(list.criador)}\n**Código da playlist:** \`${publicCode(list)}\`\n**Visibilidade:** ${list.publico ? 'Compartilhada com a comunidade' : 'Pessoal'}\n**Músicas salvas:** ${list.faixas.length}\n\n**Lista de músicas**\n${list.faixas.map((t, idx) => `${idx + 1}. ${plain(t.title)}`).join('\n') || 'Esta playlist ainda não possui músicas.'}\n\n**Reproduzir**\nEntre na Mesa do Bardo e use \`/playlist tocar codigo:${publicCode(list)}\` na central de comandos.`,
    );
  if (sub === 'tocar') {
    ensure(
      isCommandEnabled(s.config, 'musica'),
      'A função de música está desativada no painel do Taverneiro.',
    );
    ensure(list.faixas.length, 'Essa playlist está vazia.');
    return s.reply(await s.services.music.playSaved(i, list.faixas));
  }
  ensure(
    playlistPermission(list, i.user.id, sub),
    'Somente quem criou ou um colaborador autorizado pode executar esta ação.',
  );
  if (sub === 'adicionar') {
    ensure(list.faixas.length < 50, 'A playlist chegou ao limite de 50 músicas.');
    const track = await s.resolveMusic(o.getString('busca', true), s.config.musica.maximoMinutos);
    ensure(
      s.data.playlists[id] === list &&
        !list.exclusaoPendente &&
        playlistPermission(list, i.user.id, 'adicionar'),
      'Essa playlist foi removida ou sua autorização mudou durante a busca.',
    );
    list.faixas.push(track);
  } else if (sub === 'remover') {
    const index = o.getInteger('posicao', true) - 1;
    ensure(index < list.faixas.length, 'Essa posição não existe.');
    list.faixas.splice(index, 1);
  } else if (sub === 'reordenar') {
    const from = o.getInteger('origem', true) - 1,
      to = o.getInteger('destino', true) - 1;
    ensure(
      from < list.faixas.length && to < list.faixas.length,
      'Confira as posições dentro da lista.',
    );
    list.faixas.splice(to, 0, list.faixas.splice(from, 1)[0]);
  } else if (sub === 'embaralhar') list.faixas = shuffled(list.faixas);
  else if (sub === 'compartilhar') list.publico = o.getBoolean('publico', true);
  else if (sub === 'excluir') return deletePlaylist(s, i, list);
  let board = Object.values(s.data.registros).find(
    (r) => r.tipo === 'playlist' && r.playlistId === id,
  );
  if (list.publico) {
    board ??= s.record('playlist', {
      criador: list.criador,
      playlistId: id,
      titulo: list.titulo,
      faixas: [],
    });
    board.titulo = list.titulo;
    board.faixas = structuredClone(list.faixas);
    board.status = 'aberto';
    board.sujo = true;
    s.save();
    await s.publish(board);
  } else if (board) {
    board.status = 'cancelado';
    board.titulo = 'Compartilhamento encerrado';
    board.faixas = [];
    board.sujo = true;
    s.save();
    await s.publish(board);
  }
  s.save();
  return s.reply('🎶 Playlist salva.');
}

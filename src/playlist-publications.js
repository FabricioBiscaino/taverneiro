import { publicCode } from './activity-codes.js';
/**
 * Exclusão de uma playlist e dos cartões vinculados ao registro salvo.
 * Só remove mensagens do próprio Taverneiro, no mesmo servidor e com vínculo interno validado.
 * A intenção é persistida antes da chamada ao Discord para impedir republicações em caso de falha.
 */
import { ChannelType } from 'discord.js';
import { ensure } from './activities-core.js';
import { discordAction, describeCommandError } from './command-errors.js';
import { isCommandEnabled } from './command-visibility.js';
import { validatePublication } from './publication-bindings.js';

function assertPlaylist(s, i, list) {
  ensure(
    s.data.playlists[list.id] === list && list.criador === i.user.id,
    'Somente quem criou pode excluir esta playlist.',
  );
  ensure(
    isCommandEnabled(s.config, 'playlist'),
    'A função de playlists está desativada. Reative-a para concluir a exclusão.',
  );
}

function finishPublication(s, board) {
  board.status = 'cancelado';
  board.titulo = 'Playlist excluída';
  board.faixas = [];
  board.mensagem = null;
  board.exclusaoPendente = false;
  board.publicacaoExcluida = true;
  board.excluidoEm = s.now();
  board.sujo = false;
  s.save();
}

async function removePublication(s, i, list, board) {
  // Usa a mesma fila do publicador: uma atualização já iniciada termina antes da exclusão.
  return s.lock('publicar:' + board.id, async () => {
    assertPlaylist(s, i, list);
    ensure(
      s.data.registros[board.id] === board &&
        board.tipo === 'playlist' &&
        board.playlistId === list.id &&
        board.guildId === s.config.guildId &&
        board.criador === list.criador,
      'O registro da publicação não corresponde a esta playlist. Nenhuma mensagem foi apagada.',
    );
    if (board.publicacaoExcluida) return;
    if (!board.mensagem) return finishPublication(s, board);
    ensure(board.canal, 'O canal da publicação não está registrado. Peça à equipe para conferir.');
    const context = {
      action: 'apagar a publicação da playlist',
      channelId: board.canal,
      permissions: ['Ver canal', 'Ler histórico de mensagens'],
    };

    let channel;
    try {
      channel = await discordAction(context, () => s.client.channels.fetch(board.canal));
    } catch (error) {
      // Canal excluído confirma que a publicação também não existe mais.
      if (error.code === 10003) return finishPublication(s, board);
      throw error;
    }
    ensure(
      channel?.id === board.canal &&
        channel.guildId === s.config.guildId &&
        channel.type === ChannelType.GuildText,
      'O canal salvo não corresponde a um canal de texto desta comunidade. Nenhuma mensagem foi apagada.',
    );

    let message;
    try {
      message = await discordAction(context, () => channel.messages.fetch(board.mensagem));
    } catch (error) {
      if (error.code === 10008 || error.code === 10003) return finishPublication(s, board);
      throw error;
    }
    validatePublication(s, board, channel, message);
    assertPlaylist(s, i, list);
    try {
      await discordAction(context, () => message.delete());
    } catch (error) {
      // Resposta perdida seguida de nova tentativa não deve produzir nem apagar outra mensagem.
      if (error.code !== 10008 && error.code !== 10003) throw error;
    }
    finishPublication(s, board);
  });
}

export async function deletePlaylist(s, i, list) {
  assertPlaylist(s, i, list);
  const boards = Object.values(s.data.registros).filter(
    (record) => record?.tipo === 'playlist' && record.playlistId === list.id,
  );
  ensure(
    boards.every(
      (board) =>
        s.data.registros[board.id] === board &&
        board.guildId === s.config.guildId &&
        board.criador === list.criador,
    ),
    'Há uma publicação com vínculo inconsistente. Peça à equipe para conferir antes de excluir.',
  );

  // Mantém os dados em caso de falha, mas retira a lista das consultas públicas e trava edições.
  list.exclusaoPendente = true;
  list.publico = false;
  for (const board of boards) {
    if (!board.publicacaoExcluida) board.exclusaoPendente = true;
    board.sujo = false;
  }
  s.save();
  try {
    for (const board of boards) await removePublication(s, i, list, board);
  } catch (error) {
    s.recordFailure('playlist_excluir', error);
    return s.reply(
      describeCommandError(error, i, s.config).slice(0, 1450) +
        `\n\nA exclusão ficou pendente. Os dados foram preservados e a playlist está fora das consultas públicas. Após corrigir a causa, tente /playlist excluir codigo:${publicCode(list)} novamente.`,
    );
  }
  delete s.data.playlists[list.id];
  s.save();
  return s.reply(
    boards.length
      ? '✅ Playlist excluída. A publicação vinculada no canal também foi removida.'
      : '✅ Playlist excluída.',
  );
}

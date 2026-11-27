import { publicCode } from './activity-codes.js';
/**
 * Anexos de destaques: download limitado, cópia privada no SQLite e publicação após revisão.
 * Nunca baixe URLs arbitrárias nem publique arquivos pendentes em canais públicos.
 */
import { createHash } from 'node:crypto';
import { PermissionFlagsBits as P } from 'discord.js';
import { ensure } from './activities-core.js';
import { plain, mention } from './activities-cards.js';
import { embed, UserError } from './utils.js';
import { discordAction } from './command-errors.js';
import { isCommandEnabled } from './command-visibility.js';
import { activityFunctionEnabled } from './panel-settings.js';

// AJUSTE TÉCNICO: limites próprios do recurso, independentes do Nitro do remetente.
export const HIGHLIGHT_MAX_BYTES = 8 * 1024 * 1024;
const STORAGE_MAX_BYTES = 512 * 1024 * 1024;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function database(s) {
  const db = s.store.database?.db;
  ensure(db, 'O armazenamento SQLite não está disponível para receber anexos. Avise a equipe.');
  db.exec(`CREATE TABLE IF NOT EXISTS highlight_media (
    guild TEXT NOT NULL, clip TEXT NOT NULL, name TEXT NOT NULL,
    mime TEXT NOT NULL, hash TEXT NOT NULL, bytes BLOB NOT NULL,
    PRIMARY KEY (guild, clip)
  )`);
  return db;
}

function mediaFormat(bytes) {
  if (bytes.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')))
    return ['png', 'image/png'];
  if (bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255) return ['jpg', 'image/jpeg'];
  if (['GIF87a', 'GIF89a'].includes(bytes.subarray(0, 6).toString('ascii')))
    return ['gif', 'image/gif'];
  if (
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP'
  )
    return ['webp', 'image/webp'];
  if (
    bytes.subarray(4, 8).toString('ascii') === 'ftyp' &&
    ['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ', 'MSNV'].includes(
      bytes.subarray(8, 12).toString('ascii'),
    )
  )
    return ['mp4', 'video/mp4'];
  if (
    bytes.subarray(0, 4).equals(Buffer.from('1a45dfa3', 'hex')) &&
    bytes.subarray(0, 256).includes(Buffer.from('webm'))
  )
    return ['webm', 'video/webm'];
  throw new UserError('Anexo não reconhecido. Envie PNG, JPG, GIF, WEBP, MP4 ou WEBM.');
}

export async function downloadHighlight(attachment, fetcher = fetch) {
  ensure(
    Number.isSafeInteger(attachment.size) &&
      attachment.size > 0 &&
      attachment.size <= HIGHLIGHT_MAX_BYTES,
    'O anexo deve ter até 8 MiB. Para vídeos maiores, envie um link do YouTube, Twitch ou Steam.',
  );
  let url;
  try {
    url = new URL(attachment.url);
  } catch {
    /* validação abaixo */
  }
  ensure(
    url?.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      ['cdn.discordapp.com', 'media.discordapp.net'].includes(url.hostname) &&
      /^\/attachments\/\d+\/\d+\/[^/]+$/.test(url.pathname),
    'O arquivo precisa ser anexado diretamente pelo Discord.',
  );
  try {
    const response = await fetcher(url.href, {
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    ensure(
      response.ok && response.body,
      'Não foi possível baixar o anexo. Selecione o arquivo novamente.',
    );
    const declared = Number(response.headers.get('content-length'));
    ensure(!declared || declared <= HIGHLIGHT_MAX_BYTES, 'O anexo ultrapassa o limite de 8 MiB.');
    const reader = response.body.getReader(),
      chunks = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.byteLength;
        ensure(size <= HIGHLIGHT_MAX_BYTES, 'O anexo ultrapassa o limite de 8 MiB.');
        chunks.push(Buffer.from(part.value));
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    ensure(
      size === attachment.size,
      'O download do anexo ficou incompleto. Envie o arquivo novamente.',
    );
    const bytes = Buffer.concat(chunks),
      [extension, mime] = mediaFormat(bytes);
    return { bytes, extension, mime, hash: digest(bytes) };
  } catch (error) {
    if (error instanceof UserError) throw error;
    throw new UserError(
      'Não foi possível receber o anexo do Discord. Tente selecionar o arquivo novamente.',
    );
  }
}

export function saveHighlight(s, clip, media) {
  ensure(
    s.cfg.ativo &&
      isCommandEnabled(s.config, 'destaque') &&
      activityFunctionEnabled(s.config, 'destaque'),
    'Destaques estão pausados ou desativados no painel.',
  );
  if (!media) {
    s.data.clipes[clip.id] = clip;
    s.save();
    return;
  }
  const db = database(s);
  clip.anexo = {
    nome: `destaque-${clip.id}.${media.extension}`,
    tipo: media.mime,
    tamanho: media.bytes.length,
  };
  const revision = s.store.revision;
  db.exec('BEGIN IMMEDIATE');
  try {
    const used = db
      .prepare('SELECT COALESCE(SUM(length(bytes)),0) AS total FROM highlight_media')
      .get().total;
    ensure(
      used + media.bytes.length <= STORAGE_MAX_BYTES,
      'O armazenamento de anexos chegou ao limite. Avise a equipe ou envie um link.',
    );
    db.prepare(
      'INSERT INTO highlight_media(guild,clip,name,mime,hash,bytes) VALUES(?,?,?,?,?,?)',
    ).run(s.config.guildId, clip.id, clip.anexo.nome, media.mime, media.hash, media.bytes);
    s.data.clipes[clip.id] = clip;
    s.save();
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    delete s.data.clipes[clip.id];
    s.store.revision = revision;
    throw error;
  }
}

export function highlightFile(s, clip) {
  const row = database(s)
    .prepare('SELECT * FROM highlight_media WHERE guild=? AND clip=?')
    .get(s.config.guildId, clip.id);
  ensure(
    row,
    'A cópia do anexo não foi encontrada no SQLite. Restaure um backup ou peça um novo envio.',
  );
  const bytes = Buffer.from(row.bytes);
  ensure(
    row.name === clip.anexo.nome &&
      row.mime === clip.anexo.tipo &&
      bytes.length === clip.anexo.tamanho &&
      bytes.length <= HIGHLIGHT_MAX_BYTES &&
      digest(bytes) === row.hash,
    'A cópia do anexo não passou na verificação. Avise a equipe; nenhum arquivo foi publicado.',
  );
  return { attachment: bytes, name: row.name };
}

export function discardHighlightFile(s, clip) {
  if (clip.anexo)
    database(s)
      .prepare('DELETE FROM highlight_media WHERE guild=? AND clip=?')
      .run(s.config.guildId, clip.id);
}

export function highlightPreview(s, clip) {
  const result = s.view(
    `🌟 Envio #${publicCode(clip)} — aguardando revisão`,
    `**Autor:** ${mention(clip.criador)}\n\n${plain(clip.descricao)}\n\nEste anexo ainda não foi publicado. Use /destaque aprovar ou /destaque recusar com este código.`,
  );
  result.files = [highlightFile(s, clip)];
  if (clip.anexo.tipo.startsWith('image/'))
    result.embeds[0].setImage(`attachment://${clip.anexo.nome}`);
  return result;
}

// Um post por anexo aprovado evita expiração de links CDN e o limite agregado de 25 MiB por mensagem.
// A votação usa o link permanente da mensagem; o arquivo local também acompanha o backup do SQLite.
export async function publishHighlightFile(s, clip) {
  if (!clip.anexo) return;
  ensure(
    s.cfg.ativo &&
      isCommandEnabled(s.config, 'destaque') &&
      activityFunctionEnabled(s.config, 'destaque'),
    'Destaques estão pausados ou desativados no painel.',
  );
  const ch = await s.channel('destaques', null, clip.publicacaoAnexo?.canal);
  if (clip.publicacaoAnexo) {
    const msg = await discordAction(
      { action: 'consultar o anexo aprovado', channelId: ch.id },
      () =>
        ch.messages.fetch(clip.publicacaoAnexo.mensagem).catch((error) => {
          if (error.code === 10008) return null;
          throw error;
        }),
    );
    if (msg) {
      ensure(
        msg.author.id === s.client.user.id &&
          msg.attachments.some((a) => a.name === clip.anexo.nome),
        'A mensagem salva não corresponde ao anexo do Taverneiro. Peça à equipe para revisar o registro.',
      );
      return;
    }
  }
  const me = ch.guild.members.me ?? (await ch.guild.members.fetchMe());
  ensure(
    ch.permissionsFor(me)?.has(P.AttachFiles),
    `Permita Anexar arquivos ao Taverneiro em <#${ch.id}> e confira os bloqueios da categoria. Depois tente aprovar novamente.`,
  );
  const file = highlightFile(s, clip);
  const card = embed(
    `🌟 Destaque aprovado #${publicCode(clip)}`,
    `**Autor:** ${mention(clip.criador)}\n\n${plain(clip.descricao)}\n\nEste envio foi aprovado pela equipe e poderá participar da votação.`,
  );
  if (clip.anexo.tipo.startsWith('image/')) card.setImage(`attachment://${file.name}`);
  ensure(
    s.cfg.ativo &&
      isCommandEnabled(s.config, 'destaque') &&
      activityFunctionEnabled(s.config, 'destaque'),
    'Destaques estão pausados ou desativados no painel.',
  );
  const message = await discordAction(
    {
      action: 'publicar o anexo aprovado do destaque',
      channelId: ch.id,
      permissions: ['Ver canal', 'Enviar mensagens', 'Inserir links', 'Anexar arquivos'],
    },
    () =>
      ch.send({
        embeds: [card],
        files: [file],
        allowedMentions: { parse: [] },
        nonce: createHash('sha256')
          .update(`destaque:${s.config.guildId}:${clip.id}`)
          .digest('hex')
          .slice(0, 24),
        enforceNonce: true,
      }),
  );
  clip.publicacaoAnexo = { canal: ch.id, mensagem: message.id };
  clip.url = `https://discord.com/channels/${s.config.guildId}/${ch.id}/${message.id}`;
  s.save();
}

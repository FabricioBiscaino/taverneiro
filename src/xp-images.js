import { presentationLabel, presentation } from './message-templates.js';
/**
 * Desenho dos cartões de nível e rankings geral/mensal de XP.
 * Pode ajustar cores e composição; preserve a separação dos pontos e a versão visual.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { createCanvas, loadImage, GlobalFonts } from '@napi-rs/canvas';
import { fileURLToPath } from 'node:url';
import { progressFor } from './xp.js';

GlobalFonts.registerFromPath(
  fileURLToPath(new URL('../assets/fonts/Nunito.ttf', import.meta.url)),
  'TavernaTexto',
);
GlobalFonts.registerFromPath(
  fileURLToPath(new URL('../assets/fonts/Cinzel.ttf', import.meta.url)),
  'TavernaTitulo',
);
const gold = '#e2b65e',
  white = '#f8f0df',
  muted = '#b9b2aa';
const number = (n) => Math.floor(n).toLocaleString('pt-BR');
const cache = new Map();
export const XP_RANKING_CARD_VERSION = 'podio-xp-2';
let guardian;
function label(ctx, value, x, y, size = 24, color = white, maxWidth = 1000, title = false) {
  ctx.font = `${size}px ${title ? 'TavernaTitulo' : 'TavernaTexto'}`;
  ctx.fillStyle = color;
  let str = String(presentationLabel('imagem_xp', value)).replace(/[\p{C}\r\n]/gu, '');
  if (ctx.measureText(str).width > maxWidth) {
    while (str.length && ctx.measureText(str + '…').width > maxWidth)
      str = [...str].slice(0, -1).join('');
    str += '…';
  }
  ctx.fillText(str, x, y);
}
function box(ctx, x, y, w, h, color, border = null, radius = 16) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.fillStyle = color;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
function base(height) {
  const canvas = createCanvas(1200, height),
    ctx = canvas.getContext('2d');
  ctx.lang = 'pt-BR';
  const bg = ctx.createLinearGradient(0, 0, 1200, height);
  bg.addColorStop(0, '#30201c');
  bg.addColorStop(0.45, '#151719');
  bg.addColorStop(1, '#21181b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, height);
  // Linhas discretas lembram os painéis de madeira da taverna.
  ctx.strokeStyle = '#e2b65e0d';
  ctx.lineWidth = 1;
  for (let x = 26; x < 1200; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 120, height);
    ctx.stroke();
  }
  box(ctx, 16, 16, 1168, height - 32, '#00000000', '#86663b', 24);
  box(ctx, 23, 23, 1154, height - 46, '#00000000', '#483b2c', 20);
  return { canvas, ctx };
}
async function crest(ctx, x, y, size) {
  guardian ??= loadImage(
    fileURLToPath(new URL('../assets/guardiao-da-taverna-avatar.png', import.meta.url)),
  ).catch(() => null);
  const selected = presentation().identidade?.avatar;
  const img = selected
    ? await loadImage(Buffer.from(selected.split(',')[1], 'base64')).catch(() => null)
    : await guardian;
  if (!img) return;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(img, x, y, size, size);
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.strokeStyle = gold;
  ctx.lineWidth = 2;
  ctx.stroke();
}
// Avatares só podem vir dos CDNs do Discord, sem redirecionamentos ou arquivos grandes.
export async function discordAvatar(url) {
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol !== 'https:' ||
      !['cdn.discordapp.com', 'media.discordapp.net'].includes(parsed.hostname) ||
      parsed.username ||
      parsed.password ||
      parsed.port ||
      !/^\/(?:avatars|guilds|embed\/avatars)\//.test(parsed.pathname)
    )
      return null;
    const hit = cache.get(url);
    if (hit && hit.expires > Date.now()) return hit.image;
    const response = await fetch(parsed, { redirect: 'error', signal: AbortSignal.timeout(4000) });
    if (
      !response.ok ||
      !response.headers.get('content-type')?.startsWith('image/') ||
      Number(response.headers.get('content-length')) > 2e6
    )
      return null;
    const reader = response.body.getReader(),
      chunks = [];
    let size = 0;
    try {
      while (true) {
        const part = await reader.read();
        if (part.done) break;
        size += part.value.length;
        if (size > 2e6) {
          await reader.cancel();
          return null;
        }
        chunks.push(Buffer.from(part.value));
      }
    } finally {
      reader.releaseLock();
    }
    const image = await loadImage(Buffer.concat(chunks));
    if (image.width > 2048 || image.height > 2048) return null;
    if (cache.size >= 100) cache.delete(cache.keys().next().value);
    cache.set(url, { image, expires: Date.now() + 3600000 });
    return image;
  } catch {
    return null;
  }
}
async function avatar(ctx, member, x, y, size, fetchAvatar) {
  const image = member.avatar ? await fetchAvatar(member.avatar) : null;
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#58393c';
  ctx.fillRect(x, y, size, size);
  if (image) ctx.drawImage(image, x, y, size, size);
  else {
    ctx.textAlign = 'center';
    label(
      ctx,
      [...(member.nome || '?')][0].toUpperCase(),
      x + size / 2,
      y + size * 0.69,
      size * 0.48,
      gold,
    );
  }
  ctx.restore();
}
async function rankingPodium(ctx, rows, tipo, fetchAvatar) {
  for (const [position, x] of [
    [2, 66],
    [1, 430],
    [3, 794],
  ]) {
    const first = position === 1,
      y = first ? 230 : 248,
      height = first ? 270 : 252;
    const color = first ? gold : position === 2 ? '#c7d0d8' : '#c48d61';
    box(
      ctx,
      x,
      y,
      340,
      height,
      first ? '#493127' : '#ffffff07',
      first ? '#e2b65e99' : color + '55',
      20,
    );
    box(ctx, x + 18, y + 15, 100, 28, color + '18', null, 14);
    ctx.textAlign = 'center';
    label(ctx, `${position}º LUGAR`, x + 68, y + 35, 14, color, 96);
    const row = rows[position - 1];
    if (!row) {
      label(ctx, 'Lugar em aberto', x + 170, y + 132, 25, muted, 300);
      label(ctx, 'Continue sua jornada na Taverna.', x + 170, y + 173, 17, color, 304);
      ctx.textAlign = 'left';
      continue;
    }
    await avatar(ctx, row, x + 134, y + 42, 72, fetchAvatar);
    ctx.beginPath();
    ctx.arc(x + 170, y + 78, 39, 0, Math.PI * 2);
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.textAlign = 'center';
    label(ctx, row.nome, x + 170, y + 150, 26, white, 302);
    box(ctx, x + 99, y + 165, 142, 30, '#00000035', color + '33', 15);
    label(ctx, `NÍVEL ${number(progressFor(row.total).nivel)}`, x + 170, y + 186, 17, color, 134);
    label(
      ctx,
      `${number(tipo === 'mensal' ? row.mensal : row.total)} XP`,
      x + 170,
      y + 229,
      first ? 30 : 27,
      color,
      304,
    );
    if (first)
      label(
        ctx,
        tipo === 'mensal' ? 'LÍDER DO MÊS' : 'LÍDER GERAL',
        x + 170,
        y + 253,
        12,
        muted,
        300,
      );
    ctx.textAlign = 'left';
  }
}
export async function renderRanking({
  rows,
  tipo = 'geral',
  mes = '',
  pagina = 1,
  paginas = 1,
  total = rows.length,
  now = Date.now(),
  fetchAvatar = discordAvatar,
}) {
  // Compatibilidade com chamadas antigas: o quiz sempre usa seu visual exclusivo.
  if (tipo === 'quiz') {
    const { renderQuizRanking } = await import('./quiz-images.js');
    return renderQuizRanking({ rows, mes, total, now, fetchAvatar });
  }
  const avatars = new Map(
    await Promise.all(
      rows.filter((r) => r.avatar).map(async (r) => [r.avatar, await fetchAvatar(r.avatar)]),
    ),
  );
  fetchAvatar = async (url) => avatars.get(url) ?? null;
  // O pódio representa os três primeiros do servidor, somente na primeira página.
  const podium = pagina === 1 && rows.length > 0 && ['geral', 'mensal'].includes(tipo);
  const listed = podium ? rows.slice(3) : rows;
  const listY = podium ? 568 : 260;
  const height = podium
    ? listed.length
      ? listY + listed.length * 78 + 52
      : 594
    : 320 + Math.max(3, rows.length) * 78;
  const { canvas, ctx } = base(height);
  await crest(ctx, 50, 48, 100);
  label(ctx, 'TAVERNA DO NORTE', 180, 82, 31, gold, 940, true);
  label(
    ctx,
    tipo === 'quiz' ? 'Desafio do Bardo' : tipo === 'mensal' ? 'Ranking mensal' : 'Ranking geral',
    180,
    124,
    38,
    white,
    900,
    true,
  );
  label(
    ctx,
    ['mensal', 'quiz'].includes(tipo)
      ? `Temporada ${mes.split('-').reverse().join('/')} • horário de Brasília`
      : 'A jornada dos aventureiros • XP acumulado',
    52,
    194,
    22,
    muted,
  );
  if (podium) await rankingPodium(ctx, rows, tipo, fetchAvatar);
  if (!podium || listed.length) {
    label(ctx, podium ? 'DEMAIS AVENTUREIROS' : 'POSIÇÃO / AVENTUREIRO', 66, listY - 18, 16, gold);
    label(ctx, tipo === 'quiz' ? '' : 'NÍVEL', 842, listY - 18, 16, gold);
    ctx.textAlign = 'right';
    label(
      ctx,
      tipo === 'quiz' ? 'PONTOS' : tipo === 'mensal' ? 'XP NO MÊS' : 'XP TOTAL',
      1130,
      listY - 18,
      16,
      gold,
    );
    ctx.textAlign = 'left';
  }
  for (let idx = 0; idx < listed.length; idx++) {
    const row = listed[idx],
      y = listY + idx * 78,
      rank = (pagina - 1) * 10 + idx + (podium ? 4 : 1);
    box(
      ctx,
      48,
      y,
      1104,
      66,
      rank === 1 ? '#4c3128' : '#ffffff07',
      rank <= 3 ? '#9e783c' : '#ffffff10',
      12,
    );
    const color = rank === 1 ? gold : rank === 2 ? '#c7d0d8' : rank === 3 ? '#c48d61' : muted;
    label(ctx, `#${rank}`, 66, y + 43, 25, color, 75);
    await avatar(ctx, row, 154, y + 9, 48, fetchAvatar);
    label(ctx, row.nome, 222, y + 43, 26, white, 585);
    if (tipo !== 'quiz')
      label(ctx, number(progressFor(row.total).nivel), 851, y + 43, 26, gold, 110);
    ctx.textAlign = 'right';
    label(ctx, number(tipo === 'mensal' ? row.mensal : row.total), 1129, y + 43, 27, white, 170);
    ctx.textAlign = 'left';
  }
  if (!rows.length) {
    label(ctx, 'A próxima lenda pode ser você.', 80, 328, 31, gold, 1000, true);
    label(
      ctx,
      tipo === 'quiz'
        ? 'Responda aos desafios do Bardo e conquiste seu lugar.'
        : 'Converse nos salões da Taverna ou participe das salas de voz.',
      80,
      374,
      24,
      muted,
    );
  }
  const bottom = canvas.height - 38;
  label(ctx, `${total} participante(s) • página ${pagina}/${paginas}`, 52, bottom, 18, muted, 610);
  ctx.textAlign = 'right';
  label(
    ctx,
    new Date(now).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
    1148,
    bottom,
    18,
    muted,
    450,
  );
  return canvas.encode('png');
}
export async function renderLevel({
  member,
  posicao = null,
  mensal = 0,
  cargo = 'A jornada começa agora',
  meta = null,
  fetchAvatar = discordAvatar,
}) {
  const { canvas, ctx } = base(meta ? 570 : 500),
    p = progressFor(member.total);
  await crest(ctx, 1030, 48, 106);
  label(ctx, 'JORNADA DO AVENTUREIRO', 52, 85, 28, gold, 940, true);
  label(ctx, 'Taverna do Norte', 52, 122, 22, muted);
  await avatar(ctx, member, 58, 176, 130, fetchAvatar);
  label(ctx, member.nome, 220, 216, 38, white, 660);
  label(ctx, cargo, 220, 254, 24, gold, 660);
  ctx.textAlign = 'right';
  label(ctx, `NÍVEL ${p.nivel}`, 1134, 217, 35, gold, 260, true);
  ctx.textAlign = 'left';
  label(
    ctx,
    `Posição ${posicao ? '#' + posicao : '—'}  •  ${number(member.total)} XP total  •  ${number(mensal)} XP no mês`,
    220,
    292,
    22,
    muted,
    910,
  );
  box(ctx, 58, 343, 1076, 26, '#080b0f', '#7a6138', 13);
  if (p.fracao > 0) {
    const fill = ctx.createLinearGradient(58, 0, 1134, 0);
    fill.addColorStop(0, '#9e5a2c');
    fill.addColorStop(1, '#efcb78');
    box(ctx, 60, 345, Math.max(8, 1072 * p.fracao), 22, fill, null, 11);
  }
  label(
    ctx,
    `${number(p.atual)} / ${number(p.necessario)} XP neste nível`,
    58,
    408,
    24,
    white,
    680,
  );
  ctx.textAlign = 'right';
  label(ctx, `Faltam ${number(p.faltam)} XP para o nível ${p.nivel + 1}`, 1134, 408, 23, gold, 650);
  ctx.textAlign = 'left';
  label(
    ctx,
    meta?.lines[0] ?? 'Conversas, companhia e novas aventuras. Cada participação conta.',
    58,
    457,
    20,
    muted,
    1080,
  );
  if (meta) {
    label(ctx, meta.lines[1], 58, 499, 18, gold, 1080);
    label(ctx, meta.lines[2], 58, 538, 17, muted, 1080);
  }
  return canvas.encode('png');
}

import { presentationLabel } from './message-templates.js';
/**
 * Desenho exclusivo do ranking mensal do Desafio do Bardo.
 * Pode ajustar cores e composição; incremente a versão visual ao mudar o desenho.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { createCanvas } from '@napi-rs/canvas';
import { discordAvatar } from './xp-images.js';

// Incluído no hash do quadro para atualizar também uma mensagem que já existe.
export const QUIZ_CARD_VERSION = 'palco-do-bardo-2';
const C = { ink: '#f5f1ff', muted: '#b9b6d3', violet: '#c0a0ff', mint: '#8fe7d0', gold: '#ffd38b' };
const safe = (value) => String(value ?? '').replace(/[\p{C}\r\n]/gu, '');
const points = (value) => Math.max(0, Math.floor(Number(value) || 0)).toLocaleString('pt-BR');

function text(ctx, value, x, y, size, color = C.ink, width = 1000, align = 'left', weight = 600) {
  ctx.font = `${weight} ${size}px TavernaTexto`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  let label = safe(presentationLabel('imagem_quiz', value));
  if (ctx.measureText(label).width > width) {
    const chars = [...label];
    while (chars.length && ctx.measureText(chars.join('') + '…').width > width) chars.pop();
    label = chars.join('') + '…';
  }
  ctx.fillText(label, x, y);
}
function box(ctx, x, y, w, h, color, border = null, r = 18) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = color;
  ctx.fill();
  if (border) {
    ctx.strokeStyle = border;
    ctx.lineWidth = 1;
    ctx.stroke();
  }
}
function line(ctx, x1, y1, x2, y2, color, width = 1) {
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function note(ctx, x, y, scale = 1, color = C.violet) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(0, 0, 7, 4.5, -0.4, 0, Math.PI * 2);
  ctx.fill();
  line(ctx, 6, -2, 6, -30, color, 2.5);
  line(ctx, 6, -30, 23, -35, color, 4);
  line(ctx, 23, -35, 23, -8, color, 2.5);
  ctx.beginPath();
  ctx.ellipse(17, -7, 7, 4.5, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}
function lyre(ctx, x, y) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = C.gold;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-40, -43);
  ctx.bezierCurveTo(-64, 12, -19, 24, -29, 58);
  ctx.lineTo(29, 58);
  ctx.bezierCurveTo(19, 24, 64, 12, 40, -43);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-40, -43);
  ctx.quadraticCurveTo(0, -18, 40, -43);
  ctx.stroke();
  for (let i = -2; i <= 2; i++)
    line(ctx, i * 10, -30 - Math.abs(i) * 3, i * 8, 48, '#ffe0a599', 1.5);
  line(ctx, -28, 48, 28, 48, C.gold, 4);
  for (const dx of [-40, 40]) {
    ctx.beginPath();
    ctx.arc(dx, -43, 5, 0, Math.PI * 2);
    ctx.fillStyle = C.gold;
    ctx.fill();
  }
  ctx.restore();
}
async function portrait(ctx, row, x, y, size, color, images) {
  ctx.save();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = '#393150';
  ctx.fillRect(x, y, size, size);
  const image = images.get(row.avatar);
  if (image) ctx.drawImage(image, x, y, size, size);
  else
    text(
      ctx,
      [...safe(row.nome || '?')][0].toLocaleUpperCase('pt-BR'),
      x + size / 2,
      y + size * 0.69,
      size * 0.44,
      color,
      size * 0.8,
      'center',
    );
  ctx.restore();
  ctx.beginPath();
  ctx.arc(x + size / 2, y + size / 2, size / 2 + 3, 0, Math.PI * 2);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  ctx.stroke();
}

export async function renderQuizRanking({
  rows,
  mes = '',
  total = rows.length,
  now = Date.now(),
  fetchAvatar = discordAvatar,
}) {
  rows = rows.slice(0, 10);
  const rest = rows.slice(3),
    columns = 2,
    rowCount = Math.ceil(rest.length / columns);
  const height = rows.length ? (rowCount ? 656 + rowCount * 76 : 610) : 562;
  const canvas = createCanvas(1200, height),
    ctx = canvas.getContext('2d');
  ctx.lang = 'pt-BR';
  const images = new Map(
    await Promise.all(
      [...new Set(rows.map((row) => row.avatar).filter(Boolean))].map(async (url) => [
        url,
        await fetchAvatar(url),
      ]),
    ),
  );

  const bg = ctx.createLinearGradient(0, 0, 1200, height);
  bg.addColorStop(0, '#24213f');
  bg.addColorStop(0.52, '#111723');
  bg.addColorStop(1, '#1b1630');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 1200, height);
  for (const [x, color] of [
    [80, '#a27bff'],
    [600, '#5cd8c0'],
    [1120, '#9b7aff'],
  ]) {
    const glow = ctx.createRadialGradient(x, 0, 0, x, 0, 470);
    glow.addColorStop(0, color + '25');
    glow.addColorStop(1, color + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, 1200, height);
  }
  box(ctx, 18, 18, 1164, height - 36, '#00000000', '#72669766', 26);
  box(ctx, 40, 44, 6, 108, C.mint, null, 3);
  text(ctx, 'TAVERNA DO NORTE  /  QUIZ MENSAL', 66, 69, 18, C.mint, 760, 'left', 800);
  text(ctx, 'Desafio do Bardo', 62, 126, 52, C.ink, 880, 'left', 900);
  text(ctx, 'Conhecimento em jogo. Seu nome no palco.', 66, 166, 23, C.muted, 820, 'left', 500);
  box(ctx, 66, 188, 258, 36, '#c0a0ff15', '#b8a0ed44', 18);
  text(
    ctx,
    `TEMPORADA ${safe(mes).split('-').reverse().join('/')}`,
    195,
    212,
    16,
    C.violet,
    235,
    'center',
    800,
  );
  text(
    ctx,
    `${points(total)} ${Number(total) === 1 ? 'participante' : 'participantes'} na disputa`,
    344,
    212,
    18,
    C.muted,
    510,
    'left',
    500,
  );
  for (let i = 0; i < 5; i++) line(ctx, 952, 82 + i * 12, 1132, 82 + i * 12, '#c0a0ff17');
  lyre(ctx, 1044, 119);
  note(ctx, 939, 178, 0.64, '#8fe7d077');
  note(ctx, 1125, 58, 0.6, '#c0a0ff77');

  if (!rows.length) {
    box(ctx, 66, 262, 1068, 192, '#ffffff05', '#b8a0ed22', 22);
    note(ctx, 162, 364, 1.5, C.violet);
    text(ctx, 'O palco espera sua primeira estrela.', 252, 333, 32, C.ink, 820, 'left', 800);
    text(
      ctx,
      'Responda aos desafios e inaugure o placar do mês.',
      252,
      378,
      23,
      C.muted,
      810,
      'left',
      500,
    );
    text(
      ctx,
      'Sua próxima resposta pode abrir o espetáculo.',
      252,
      416,
      19,
      C.mint,
      810,
      'left',
      500,
    );
  } else {
    // Pódio próprio do quiz: segundo à esquerda, campeão ao centro e terceiro à direita.
    for (const [rank, x] of [
      [2, 66],
      [1, 430],
      [3, 794],
    ]) {
      const row = rows[rank - 1],
        champion = rank === 1,
        y = champion ? 250 : 268,
        w = 340,
        h = champion ? 244 : 226;
      const color = champion ? C.gold : rank === 2 ? C.mint : C.violet;
      box(
        ctx,
        x,
        y,
        w,
        h,
        champion ? '#322b3d' : '#ffffff07',
        champion ? '#e5c18288' : '#b8a0ed33',
        20,
      );
      box(ctx, x + 18, y + 16, champion ? 100 : 45, 27, color + '18', null, 13);
      text(
        ctx,
        champion ? '1º LUGAR' : `${rank}º`,
        x + 18 + (champion ? 50 : 22.5),
        y + 35,
        14,
        color,
        95,
        'center',
        900,
      );
      if (row) {
        await portrait(ctx, row, x + 134, y + (champion ? 44 : 37), 72, color, images);
        text(
          ctx,
          row.nome || 'Aventureiro',
          x + w / 2,
          y + (champion ? 153 : 143),
          26,
          C.ink,
          302,
          'center',
          800,
        );
        text(
          ctx,
          `${points(row.total)} pontos`,
          x + w / 2,
          y + (champion ? 192 : 182),
          champion ? 29 : 26,
          color,
          296,
          'center',
          900,
        );
        if (champion)
          text(ctx, 'DESTAQUE DO MÊS', x + w / 2, y + 221, 12, C.muted, 280, 'center', 800);
      } else {
        text(ctx, 'Lugar em aberto', x + w / 2, y + 123, 24, C.muted, 280, 'center', 600);
        text(
          ctx,
          'O próximo nome pode ser o seu.',
          x + w / 2,
          y + 159,
          17,
          C.violet,
          300,
          'center',
          500,
        );
      }
    }
    if (rest.length) {
      text(ctx, 'OUTROS NOMES EM DESTAQUE', 66, 536, 16, C.muted, 800, 'left', 800);
      for (let idx = 0; idx < rest.length; idx++) {
        const row = rest[idx],
          x = 66 + (idx % columns) * 546,
          y = 552 + Math.floor(idx / columns) * 76;
        box(ctx, x, y, 522, 64, '#ffffff05', '#b8a0ed16', 12);
        text(ctx, String(idx + 4).padStart(2, '0'), x + 18, y + 41, 20, C.violet, 38, 'left', 800);
        await portrait(ctx, row, x + 66, y + 13, 38, C.violet + '88', images);
        text(ctx, row.nome || 'Aventureiro', x + 122, y + 39, 22, C.ink, 245, 'left', 700);
        text(ctx, `${points(row.total)} pts`, x + 502, y + 40, 22, C.mint, 130, 'right', 800);
      }
    }
  }
  const footer = height - 59;
  line(ctx, 66, footer - 23, 1134, footer - 23, '#b8a0ed33');
  text(ctx, 'TOP 10  ·  PONTOS DO QUIZ', 66, footer + 8, 16, C.violet, 450, 'left', 800);
  text(ctx, '/quiz ranking', 66, footer + 33, 16, C.muted, 400, 'left', 500);
  text(
    ctx,
    new Date(now).toLocaleString('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      dateStyle: 'short',
      timeStyle: 'short',
    }),
    1134,
    footer + 8,
    17,
    C.muted,
    590,
    'right',
    500,
  );
  text(ctx, 'Temporada e horários de Brasília', 1134, footer + 33, 15, C.muted, 590, 'right', 500);
  return canvas.encode('png');
}

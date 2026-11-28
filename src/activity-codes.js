/**
 * Códigos públicos por função. IDs internos continuam globais e nunca são renumerados.
 * Preserve contadores no SQLite mesmo depois do expurgo; não aceite IDs antigos como aliases ambíguos.
 */
import { UserError } from './utils.js';

const numberCode = (value) => /^[1-9]\d{0,8}$/.test(String(value));
export const publicCode = (row) => String(row?.codigo ?? row?.id ?? '');
const tables = {
  playlist: 'playlists',
  mentor: 'pedidosMentoria',
  lembrar: 'lembretes',
  alerta: 'alertas',
  destaque: 'clipes',
};
const recordTypes = new Set([
  'grupo',
  'agenda',
  'campeonato',
  'quiz',
  'votacao',
  'aventura',
  'destaques',
  'atendimento',
]);
export const recordCodeScope = (type) => (recordTypes.has(type) ? type : `quadro_${type}`);

export function nextPublicCode(data, scope) {
  const counters = (data.sequenciasFuncoes ??= {});
  const previous = Object.hasOwn(counters, scope) ? counters[scope] : 0;
  if (!Number.isSafeInteger(previous) || previous < 0 || previous >= 999999999)
    throw new UserError(
      'A sequência de códigos desta função precisa de revisão. Nenhum código foi reutilizado.',
    );
  counters[scope] = previous + 1;
  return String(counters[scope]);
}

export function migrateActivityCodes(data) {
  if (data.versaoCodigos === 1) return false;
  const groups = new Map();
  const add = (scope, row) => {
    if (!groups.has(scope)) groups.set(scope, []);
    groups.get(scope).push(row);
  };
  for (const row of Object.values(data.registros ?? {})) add(recordCodeScope(row.tipo), row);
  for (const [scope, table] of Object.entries(tables))
    for (const row of Object.values(data[table] ?? {})) add(scope, row);
  const counters = {};
  for (const [scope, rows] of groups) {
    rows.sort(
      (a, b) => (Number(a.criado) || 0) - (Number(b.criado) || 0) || Number(a.id) - Number(b.id),
    );
    let index = 0;
    for (const row of rows) {
      row.codigo = String(++index);
      if (row.tipo === 'atendimento' && row.canal) row.atualizarNumeroCanal = true;
    }
    counters[scope] = index;
  }
  for (const row of Object.values(data.registros ?? {}))
    if (row.tipo === 'playlist' && data.playlists?.[row.playlistId])
      row.playlistCodigo = publicCode(data.playlists[row.playlistId]);
  for (const rating of Object.values(data.melhorias?.avaliacoes ?? {}))
    rating.protocolo = publicCode(data.registros?.[rating.registro]) || String(rating.registro);
  data.sequenciasFuncoes = counters;
  data.versaoCodigos = 1;
  return true;
}

export function findPublicRecord(data, type, code, guildId) {
  if (!numberCode(code)) throw new UserError('Confira o código numérico informado.');
  const table = tables[type];
  const matches = Object.values(table ? (data[table] ?? {}) : (data.registros ?? {})).filter(
    (row) =>
      (table || row.tipo === type) &&
      (!row.guildId || row.guildId === guildId) &&
      publicCode(row) === String(code),
  );
  if (matches.length !== 1)
    throw new UserError(
      'Registro não encontrado para esta função. Confira o novo código exibido no cartão ou na listagem.',
    );
  return matches[0];
}

export function activityCodeInteraction(interaction, data, guildId) {
  const code = interaction.options.getString?.('codigo');
  if (code == null) return interaction;
  const row = findPublicRecord(data, interaction.commandName, code, guildId);
  const options = new Proxy(interaction.options, {
    get(target, key) {
      if (key === 'getString')
        return (name, ...args) => (name === 'codigo' ? row.id : target.getString(name, ...args));
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
  // Métodos do Discord conservam o receptor original (inclusive respostas privadas).
  return new Proxy(interaction, {
    get(target, key) {
      if (key === 'options') return options;
      const value = Reflect.get(target, key, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}

export function notificationCodeText(data, job) {
  const table = tables[job.func];
  const row = (table && data[table]?.[job.record]) || data.registros?.[job.record];
  const content = job.content;
  if (
    !row ||
    !numberCode(row.id) ||
    !/^[a-z_]+$/.test(job.func) ||
    publicCode(row) === String(row.id)
  )
    return content;
  const id = String(row.id),
    code = publicCode(row);
  let text = content;
  if (job.func === 'atendimento')
    text = text.replaceAll(`Seu atendimento **${id}**`, `Seu atendimento **${code}**`);
  if (job.func === 'mentor')
    text = text
      .replace(
        new RegExp(`(com o código )${id}(?=\\.|\\s|$)`, 'g'),
        (_match, prefix) => prefix + code,
      )
      .replace(
        new RegExp(`(\\*\\*Código do pedido:\\*\\* )${id}(?!\\d)`, 'g'),
        (_match, prefix) => prefix + code,
      );
  return text.replace(
    new RegExp(`(/${job.func} [a-z_]+ codigo:)${id}(?!\\d)`, 'g'),
    (_match, prefix) => prefix + code,
  );
}

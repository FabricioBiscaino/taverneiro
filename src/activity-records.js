import { publicCode } from './activity-codes.js';
/**
 * Localização dos registros de atividades e painéis válidos.
 * Preserve a conferência conjunta de servidor, canal, autor e registro.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { ensure } from './activities-core.js';
import { plain, stamp } from './activities-cards.js';
import { statusLabel } from './card-text.js';

export function own(table, id, user) {
  ensure(/^[1-9]\d{0,8}$/.test(String(id)), 'Confira o código informado.');
  const r = table[id];
  ensure(r?.criador === user, 'Esse registro não pertence à sua conta ou não foi encontrado.');
  return r;
}

export function listRecords(s, i) {
  const name = i.commandName;
  return s.view(
    '📜 Registros da Taverna',
    Object.values(s.data.registros)
      .filter(
        (r) =>
          r.tipo === name && (r.status !== 'rascunho' || r.criador === i.user.id || s.isStaff(i)),
      )
      .slice(-20)
      .reverse()
      .map(
        (r) =>
          `**${plain(r.titulo ?? r.jogo ?? r.pergunta)}**\n**Código:** ${publicCode(r)} • **Situação:** ${statusLabel(r.status)}${r.inicio ? '\n**Início:** ' + stamp(r.inicio) : ''}`,
      )
      .join('\n\n') || 'Ainda não há atividades disponíveis para esta consulta.',
  );
}

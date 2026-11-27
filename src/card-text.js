import { presentation, presentationRevision } from './message-templates.js';
/**
 * Vocabulário de apresentação dos cartões e consultas.
 * Pode ajustar os rótulos; não altere as chaves de status gravadas nos registros.
 * As traduções abaixo são apenas visuais e não mudam as regras das funções.
 */
import { escapeMarkdown } from 'discord.js';

// Renova os quadros automáticos existentes quando os textos desta apresentação mudarem.
export const CARD_TEXT_VERSION = '3.3.0';

const statuses = Object.freeze({
  aberto: 'Aberto',
  aberta: 'Aberta',
  rascunho: 'Rascunho',
  criando: 'Em preparação',
  em_andamento: 'Em andamento',
  em_jogo: 'Em jogo',
  andamento: 'Em andamento',
  iniciado: 'Em andamento',
  pendente: 'Pendente',
  agendado: 'Agendado',
  enviando: 'Enviando',
  aceito: 'Aceito',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
  revogado: 'Aprovação revogada',
  concluido: 'Concluído',
  concluida: 'Concluída',
  encerrado: 'Encerrado',
  encerrada: 'Encerrada',
  cancelado: 'Cancelado',
  cancelada: 'Cancelada',
  enviado: 'Enviado',
  entregue: 'Entregue',
  falhou: 'Falha na entrega',
  expirado: 'Prazo encerrado',
  pausado: 'Pausado',
  ativo: 'Ativo',
});

export function statusLabel(value) {
  return Object.hasOwn(statuses, value)
    ? statuses[value]
    : escapeMarkdown(String(value || 'Não informado').replace(/@/g, '@\u200b')).slice(0, 80);
}

export function seasonLabel(value) {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(String(value));
  return match ? `${match[2]}/${match[1]}` : 'Não informada';
}

export function cardTextVersion() {
  const p = presentation();
  return Object.keys(p.modelos ?? {}).length ||
    p.identidade?.avatar ||
    (p.identidade?.nome && p.identidade.nome !== 'Taverneiro')
    ? CARD_TEXT_VERSION + ':' + presentationRevision()
    : CARD_TEXT_VERSION;
}

/** Disponibilidade informada pelo mentor; nunca apresenta data de cadastro como data da sessão. */
import { escapeMarkdown } from 'discord.js';
const plain = (value, limit = 220) => {
  const text = escapeMarkdown(String(value ?? '').replace(/@/g, '@\u200b'));
  return text.length > limit ? text.slice(0, limit - 1) + '…' : text;
};
const mention = (id) => `<@${id}>`;
export function mentorDetails(offer) {
  return `**Game:** ${plain(offer.jogo, 100)}\n**Mentor:** ${mention(offer.criador ?? offer.mentor)}\n**Data:** ${plain(offer.dataDisponivel || 'A combinar', 100)}\n**Horário:** ${plain(offer.horarios || 'A combinar', 160)}${offer.descricao ? '\n**Como posso ajudar:** ' + plain(offer.descricao) : ''}`;
}

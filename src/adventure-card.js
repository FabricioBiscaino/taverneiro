/** Um único cartão por rodada. Seletores operam apenas na mensagem pública vinculada. */
import {
  ActionRowBuilder,
  StringSelectMenuBuilder,
  ButtonBuilder,
  ButtonStyle,
  escapeMarkdown,
} from 'discord.js';
import { embed } from './utils.js';
import { publicCode } from './activity-codes.js';
import { adventureResults } from './adventure-core.js';
const plain = (v) => escapeMarkdown(String(v ?? '').replace(/@/g, '@\u200b')).slice(0, 400);
const stamp = (n) => `<t:${Math.floor(n / 1000)}:f>`;
const labels = {
  indicacoes: 'Indicações abertas',
  votacao: 'Votação aberta',
  resultado: 'Resultado disponível',
  organizada: 'Jogatina organizada',
  encerrada: 'Rodada encerrada',
};
export function adventureCard(r) {
  const active = r.status === 'aberto',
    games = r.jogos ?? [],
    components = [],
    counts = adventureResults(r).counts;
  const winner = games.find((g) => g.id === r.vencedor);
  let body = `**Etapa:** ${labels[r.fase] ?? 'Rodada encerrada'}\n**Rodada:** ${publicCode(r)}`;
  if (active && ['indicacoes', 'votacao'].includes(r.fase))
    body += `\n**Prazo:** ${stamp(r.encerra)} (horário de Brasília)`;
  body +=
    '\n\n' +
    (games
      .map(
        (g, idx) =>
          `**${idx + 1}. ${plain(g.titulo)}**\n🎮 ${Object.values(r.tenho ?? {}).filter((a) => a.includes(g.id)).length} possuem • ⚔️ ${Object.values(r.interessados ?? {}).filter((a) => a.includes(g.id)).length} interessados${r.fase !== 'indicacoes' ? ' • 🗳️ ' + (counts.find((v) => v.id === g.id)?.votos ?? 0) + ' votos' : ''}`,
      )
      .join('\n\n') || 'Nenhum jogo indicado. Use **Indicar jogo** ou `/aventura indicar`.');
  if (winner) body += `\n\n🏆 **Jogo escolhido: ${plain(winner.titulo)}**`;
  else if (r.fase === 'resultado')
    body +=
      '\n\n**Sem vencedor único:** ' +
      (r.vencedores?.length ? 'houve empate.' : 'nenhum voto foi registrado.') +
      ' A equipe pode abrir outra votação com `/aventura votar`.';
  if (r.convertido?.grupo)
    body += `\n**Grupo:** ${r.grupoUrl ?? 'criado; consulte o canal de grupos.'}`;
  if (r.convertido?.agenda)
    body += `\n**Agenda:** ${r.agendaUrl ?? 'criada; consulte o canal da agenda.'}`;
  if (r.motivo) body += `\n\n**Encerramento:** ${plain(r.motivo)}`;
  body +=
    '\n\nInforme os jogos que possui e seu interesse. As escolhas são independentes e podem ser alteradas. **Interesse não reserva vaga:** confirme sua entrada no cartão do grupo. Sem conexão obrigatória com a Steam.';
  if (active && games.length) {
    for (const [action, label] of [
      ['tenho', '🎮 Jogos que tenho'],
      ['quero', '⚔️ Jogos que quero jogar'],
      ...(r.fase === 'votacao' ? [['votar', '🗳️ Escolher meu voto']] : []),
    ]) {
      const options = games
        .filter((g) => action !== 'votar' || r.candidatos.includes(g.id))
        .map((g) => ({ label: g.titulo.slice(0, 100), value: g.id }));
      components.push(
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`aventura:${r.id}:${action}`)
            .setPlaceholder(label)
            .setMinValues(action === 'votar' ? 1 : 0)
            .setMaxValues(action === 'votar' ? 1 : options.length)
            .addOptions(options),
        ),
      );
    }
  }
  if (active)
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`ativ:aventura:${r.id}:indicar`)
          .setLabel('Indicar jogo')
          .setStyle(ButtonStyle.Primary)
          .setDisabled(r.fase !== 'indicacoes'),
        new ButtonBuilder()
          .setCustomId(`ativ:aventura:${r.id}:sair`)
          .setLabel('Retirar meu interesse')
          .setStyle(ButtonStyle.Secondary),
      ),
    );
  return {
    embeds: [
      embed('📜 Aventuras Esquecidas', body, 'atividade_aventura', {
        codigo: publicCode(r),
        jogo: winner?.titulo ?? 'A definir',
      }),
    ],
    components,
    allowedMentions: { parse: [] },
  };
}

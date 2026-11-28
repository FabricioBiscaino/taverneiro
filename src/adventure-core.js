/** Rodadas de Aventuras Esquecidas. Dados persistentes; possuir/interessar-se não reserva vaga. */
import { ensure, keyFor, short } from './activities-core.js';
export const ADVENTURE_DEFAULTS = Object.freeze({
  indicacoesHoras: 72,
  votacaoHoras: 48,
  limitePorMembro: 2,
  cargosResponsaveis: [],
});
export const adventureSettings = (config) => ({
  ...ADVENTURE_DEFAULTS,
  ...config.atividades?.aventura,
});
export const adventureOpen = (r) => r.tipo === 'aventura' && r.status === 'aberto';
export function currentAdventure(s) {
  return (
    Object.values(s.data.registros)
      .filter((r) => r.tipo === 'aventura' && r.guildId === s.config.guildId)
      .sort((a, b) => Number(b.id) - Number(a.id))
      .find(adventureOpen) ??
    Object.values(s.data.registros)
      .filter((r) => r.tipo === 'aventura' && r.guildId === s.config.guildId)
      .sort((a, b) => Number(b.id) - Number(a.id))[0]
  );
}
const gameKey = (value) => keyFor(value).replace(/\s+/g, ' ');
export function suggestGame(r, user, title, now, limit) {
  ensure(
    adventureOpen(r) && r.fase === 'indicacoes' && now < r.encerra,
    'As indicações desta rodada estão encerradas.',
  );
  const name = short(title, 2, 80);
  ensure(
    !/[\p{C}]/u.test(name),
    'Use um nome de jogo sem quebras de linha ou caracteres de controle.',
  );
  ensure(
    !r.jogos.some((g) => gameKey(g.titulo) === gameKey(name)),
    'Este jogo já foi indicado. Marque que tem o jogo ou quer participar no cartão.',
  );
  ensure(r.jogos.length < 10, 'Esta rodada já tem dez jogos indicados.');
  ensure(
    r.jogos.filter((g) => g.autor === user).length < limit,
    `Você pode indicar até ${limit} jogos por rodada.`,
  );
  const id = String(++r.sequenciaJogos);
  r.jogos.push({ id, titulo: name, autor: user });
  (r.tenho[user] ??= []).push(id);
  r.sujo = true;
  return id;
}
export function withdrawGame(r, user, title, now) {
  ensure(
    adventureOpen(r) && r.fase === 'indicacoes' && now < r.encerra,
    'Só é possível retirar indicações durante o prazo de indicações.',
  );
  const own = r.jogos.filter(
    (g) => g.autor === user && (!title || gameKey(g.titulo) === gameKey(title)),
  );
  ensure(
    own.length === 1,
    'Informe jogo: com o nome de uma indicação sua. Sem jogo, você precisa ter exatamente uma indicação.',
  );
  const id = own[0].id;
  r.jogos = r.jogos.filter((g) => g.id !== id);
  for (const table of [r.tenho, r.interessados])
    for (const key of Object.keys(table)) table[key] = table[key].filter((v) => v !== id);
  for (const key of Object.keys(r.votos)) if (r.votos[key] === id) delete r.votos[key];
  r.sujo = true;
}
export function setAdventureChoice(r, user, action, values, now) {
  ensure(adventureOpen(r), 'Esta rodada foi encerrada.');
  const ids = new Set(r.jogos.map((g) => g.id));
  ensure(
    Array.isArray(values) &&
      values.length <= 10 &&
      new Set(values).size === values.length &&
      values.every((id) => ids.has(id)),
    'Escolha somente jogos disponíveis nesta rodada.',
  );
  if (action === 'votar') {
    ensure(r.fase === 'votacao' && now < r.encerra, 'A votação está encerrada.');
    ensure(
      values.length === 1 && r.candidatos.includes(values[0]),
      'Escolha um jogo desta votação.',
    );
    r.votos[user] = values[0];
  } else {
    ensure(['tenho', 'quero'].includes(action), 'Opção de participação inválida.');
    ensure(
      ['indicacoes', 'votacao', 'resultado', 'organizada'].includes(r.fase),
      'Esta rodada não recebe participação.',
    );
    const table = action === 'tenho' ? r.tenho : r.interessados;
    if (values.length) table[user] = [...values];
    else delete table[user];
  }
  r.sujo = true;
}
export function adventureResults(r) {
  const counts = (r.candidatos ?? []).map((id) => ({
    id,
    votos: Object.values(r.votos).filter((v) => v === id).length,
  }));
  const best = Math.max(0, ...counts.map((v) => v.votos));
  return {
    counts,
    vencedores: best ? counts.filter((v) => v.votos === best).map((v) => v.id) : [],
  };
}
export function startAdventureVote(r, now) {
  ensure(
    adventureOpen(r) && (r.fase === 'indicacoes' || (r.fase === 'resultado' && !r.vencedor)),
    'Abra a votação após as indicações ou um resultado sem vencedor único.',
  );
  const previous = r.vencedores ?? [];
  r.candidatos =
    r.fase === 'resultado' && previous.length > 1 ? previous : r.jogos.map((g) => g.id);
  r.votos = {};
  delete r.vencedor;
  delete r.vencedores;
  if (!r.candidatos.length) {
    r.status = 'cancelado';
    r.fase = 'encerrada';
    r.encerradoEm = now;
    r.motivo = 'Nenhum jogo foi indicado.';
  } else if (r.candidatos.length === 1) {
    r.fase = 'resultado';
    r.vencedor = r.candidatos[0];
    r.vencedores = [r.vencedor];
  } else {
    r.fase = 'votacao';
    r.encerra = now + r.votacaoHoras * 3600000;
    r.rodadaVotacao = (r.rodadaVotacao ?? 0) + 1;
  }
  r.sujo = true;
}
export function finishAdventureVote(r, now) {
  ensure(
    adventureOpen(r) && r.fase === 'votacao' && now >= r.encerra,
    'A votação ainda não chegou ao prazo.',
  );
  r.vencedores = adventureResults(r).vencedores;
  r.vencedor = r.vencedores.length === 1 ? r.vencedores[0] : null;
  r.fase = 'resultado';
  r.sujo = true;
}

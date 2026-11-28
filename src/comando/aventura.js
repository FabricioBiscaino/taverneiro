/** /aventura: indicações dos membros e gestão de rodadas pela equipe. Regras no AdventureService. */
import { cmd, sub, str, member } from '../command-builders.js';
export const data = cmd(
  'aventura',
  'Escolha jogos esquecidos da biblioteca para jogar em comunidade.',
);
sub(data, 'indicar', 'Sugira um jogo que você possui.', (s) =>
  str(s, 'jogo', 'Nome do jogo', true, 80),
);
sub(data, 'lista', 'Veja a rodada atual e os jogos indicados.');
sub(data, 'retirar', 'Retire sua própria indicação durante as inscrições.', (s) =>
  str(s, 'jogo', 'Obrigatório se você indicou mais de um jogo', false, 80),
);
sub(data, 'resultado', 'Consulte o resultado e os links da jogatina.');
sub(data, 'abrir', 'Equipe: abra uma rodada de Aventuras Esquecidas.');
sub(data, 'votar', 'Equipe: abra a votação ou um desempate.');
sub(data, 'organizar', 'Equipe: abra o formulário para criar grupo e agenda.', (s) =>
  member(s, 'organizador', false),
);
sub(data, 'encerrar', 'Equipe: encerre a rodada com motivo.', (s) =>
  str(s, 'motivo', 'Motivo do encerramento', true, 300),
);
export const activity = true;
export const execute = (i, s) => s.adventures.command(i);

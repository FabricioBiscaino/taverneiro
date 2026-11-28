/**
 * Ativação de comandos, botões e publicações automáticas por função.
 * Use o menu Comandos e funções; preserve o bloqueio do serviço inteiro ao desativar.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { commandNames } from './command-files.js';

const names = new Set(commandNames);
export const visibilityPath = (name) => `comandos.visibilidade.${name}`;

const dependencies = { nivel: ['xp'], ranking: ['xp'] };
// O campo antigo também é a chave geral de execução, mantendo as preferências salvas.
export function isCommandEnabled(config, name) {
  return (
    names.has(name) &&
    config?.comandos?.visibilidade?.[name] !== false &&
    (dependencies[name] ?? []).every((parent) => isCommandEnabled(config, parent))
  );
}
export const isCommandVisible = isCommandEnabled;

const activityAliases = {
  grupos: 'grupo',
  campeonatos: 'campeonato',
  votacoes: 'votacao',
  aventuras: 'aventura',
  destaques: 'destaque',
  conquistas: 'conquista',
  livro: 'conquista',
  mentores: 'mentor',
  aniversarios: 'aniversario',
  playlists: 'playlist',
  painel_atendimento: 'atendimento',
  instrucoes: 'aniversario',
  preco: 'alerta',
  lembrete: 'lembrar',
  'mentoria-pedido': 'mentor',
  'mentoria-status': 'mentor',
  revisao: 'destaque',
};
export function activityCommand(type) {
  return activityAliases[type] ?? (names.has(type) ? type : null);
}
export function activityCommandEnabled(config, type) {
  const name = activityCommand(type);
  return !name || isCommandEnabled(config, name);
}

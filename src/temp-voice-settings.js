/**
 * Padrões e limites das mesas temporárias.
 * Tempo em segundos, categoria e sala de entrada ficam no painel ou no comando /mesa.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { UserError } from './utils.js';

// O prazo é em SEGUNDOS e pode ser configurado no painel ou em /mesa configurar.
// Mudar este padrão não substitui o prazo já salvo para a comunidade.
export const MESA_DEFAULTS = Object.freeze({
  ativo: false,
  categoriaId: '',
  entradaId: '',
  apagarAposSegundos: 120,
  limiteSalas: 10,
  limitePorMembro: 1,
  vagasPadrao: 0,
});
export const MESA_LIMITS = Object.freeze({
  apagarAposSegundos: [0, 86400],
  limiteSalas: [1, 50],
  limitePorMembro: [1, 5],
  vagasPadrao: [0, 99],
});
export function mesaSettings(config) {
  return { ...MESA_DEFAULTS, ...config.mesas };
}
export function migrateMesas(config) {
  config.mesas = mesaSettings(config);
}
export function validateMesaSettings(settings) {
  if (typeof settings.ativo !== 'boolean')
    throw new UserError('Escolha ativado ou desativado para as mesas.');
  for (const [key, [min, max]] of Object.entries(MESA_LIMITS))
    if (!Number.isSafeInteger(settings[key]) || settings[key] < min || settings[key] > max)
      throw new UserError(
        `Confira ${key}: use um número inteiro de ${min} a ${max}. O prazo é em segundos.`,
      );
  for (const key of ['categoriaId', 'entradaId'])
    if (typeof settings[key] !== 'string')
      throw new UserError('Escolha os canais das mesas no servidor.');
  if (settings.ativo && (!settings.categoriaId || !settings.entradaId))
    throw new UserError(
      'Defina a categoria e a entrada das mesas ou use /mesa preparar antes de ativar.',
    );
  if (settings.categoriaId && settings.categoriaId === settings.entradaId)
    throw new UserError('A categoria e o canal de entrada precisam ser diferentes.');
  return settings;
}
export const newMesaData = () => ({ versao: 1, salas: {} });

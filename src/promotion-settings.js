/**
 * Limite compartilhado de avisos das lojas por consulta.
 * Escolha o limite no painel, até o teto técnico definido aqui.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
// Teto de publicação compartilhado por Steam e Epic. O valor por rodada é escolhido no painel.
// A consulta /promocoes ver tem um limite próprio de cinco cartões.
export const PROMOTION_LIMIT = 15;

export function promotionLimit(settings) {
  const value = settings?.maximoPorRodada;
  return Number.isSafeInteger(value)
    ? Math.min(PROMOTION_LIMIT, Math.max(1, value))
    : PROMOTION_LIMIT;
}

export function migratePromotionLimit(config) {
  const settings = (config.promocoes ??= {});
  if (settings.limite15Aplicado === true) return false;
  if (settings.maximoPorRodada == null || settings.maximoPorRodada === 5)
    settings.maximoPorRodada = PROMOTION_LIMIT;
  settings.limite15Aplicado = true;
  return true;
}

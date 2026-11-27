/**
 * Parâmetros técnicos da execução, mantidos separados das regras das funções.
 * Alterar este arquivo exige parar e reiniciar o bot. Os valores atuais foram preservados.
 * Para pontos, horários, canais, cargos e lojas, use o painel: esses ajustes ficam no SQLite.
 */
export const OPERATION_DEFAULTS = Object.freeze({
  // Frequência de tentativa do backup automático. Unidade: milissegundos (1 hora).
  // A retenção e a verificação da cópia permanecem em database.js.
  backupIntervalMs: 60 * 60 * 1000,

  // Prazo final de encerramento. Deve permitir salvar dados e fechar as conexões.
  shutdownTimeoutMs: 5000,

  // Proteção contra pedidos repetidos do mesmo membro. Unidade: milissegundos.
  // Se alterar, mantenha a orientação ao usuário coerente em handlers.js.
  commandCooldownMs: 1800,

  // Limpeza do controle em memória; não apaga registros de atividades ou de XP.
  commandCooldownRetentionMs: 60 * 1000,
  commandCooldownMaxEntries: 1000,
});

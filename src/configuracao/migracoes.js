/**
 * Acrescenta campos novos sem substituir as preferências existentes.
 * Não acessa o cofre e não grava no banco: quem chama deve salvar a configuração ao final.
 * Ao criar uma opção nova, documente seu padrão e mantenha uma migração aditiva.
 */
import { BOT_NAME } from '../bot-identity.js';
import { migrateUpgrades } from '../upgrade-settings.js';
import { XP_DEFAULTS } from '../xp.js';
import { migrateActivities } from '../activities-service.js';
import { migrateMesas } from '../temp-voice-settings.js';
import { migrateAudit } from '../audit-policy.js';
import { migrateStreamers } from '../streamer-settings.js';
import { migratePromotionLimit } from '../promotion-settings.js';

export function migrateBotConfiguration(config, defaults) {
  if (['Guardião da Taverna', 'Guardiao da Taverna'].includes(config.nome)) config.nome = BOT_NAME;
  if (!config.despedidas || !('despedidas' in config.canais)) {
    config.despedidas ??= structuredClone(defaults.despedidas ?? { ativo: false });
    config.canais.despedidas ??= defaults.canais.despedidas ?? '';
  }

  // O que já está salvo vence o padrão. Não inverta a ordem deste merge.
  config.xp = { ...structuredClone(XP_DEFAULTS), ...config.xp };
  config.canais.ranking ??= defaults.canais.ranking ?? '';
  migrateActivities(config, defaults.atividades);
  migrateMesas(config);
  migrateAudit(config);
  migrateStreamers(config);
  migratePromotionLimit(config);
  migrateUpgrades(config);
  return config;
}

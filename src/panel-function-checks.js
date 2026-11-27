import { isCommandEnabled } from './command-visibility.js';
/** Diagnóstico somente leitura de destinos/cargos, com orientações por função. */
import {
  PANEL_FIELDS,
  PANEL_MODULES,
  activityFunctionEnabled,
  validateSettingsPatch,
} from './panel-settings.js';
export function diagnoseSettings(config, choices) {
  const checks = [];
  for (const field of PANEL_FIELDS) {
    if (!['channel', 'channels', 'role', 'roles'].includes(field.type)) continue;
    const value = field.path.split('.').reduce((v, k) => v?.[k], config) ?? field.fallback;
    if (value === '' || (Array.isArray(value) && !value.length)) {
      const module = PANEL_MODULES.find(
        (m) => m.channel && field.path === 'atividades.canais.' + m.channel,
      );
      const required =
        field.path === 'canais.comandos' ||
        (module &&
          isCommandEnabled(config, module.command) &&
          activityFunctionEnabled(config, module.command));
      checks.push({
        grupo: field.group,
        campo: field.path,
        nome: field.label,
        estado: required ? 'erro' : 'opcional',
        mensagem: required
          ? 'Esta função está ativa e precisa de um canal de publicação. Selecione o canal neste menu ou prepare os destinos pelo Discord.'
          : 'Não configurado. Selecione um destino se usar esta opção.',
      });
      continue;
    }
    try {
      validateSettingsPatch(config, { [field.path]: value }, choices);
      if (
        ['canais.ranking'].includes(field.path) &&
        choices.channels.find((c) => c.id === value)?.botCanAttach === false
      )
        throw Error('Ranking: permita Anexar arquivos ao Taverneiro nesse canal.');
      checks.push({
        grupo: field.group,
        campo: field.path,
        nome: field.label,
        estado: 'ok',
        mensagem: 'Destino e permissões conferidos.',
      });
    } catch (error) {
      const ids = Array.isArray(value) ? value : [value];
      const missing = ids.flatMap((id) => {
        const c = choices.channels.find((c) => c.id === id);
        return c?.missingPublish?.length ? [c.name + ': ' + c.missingPublish.join(', ')] : [];
      });
      checks.push({
        grupo: field.group,
        campo: field.path,
        nome: field.label,
        estado: 'erro',
        mensagem:
          error.message +
          (missing.length ? ' Falta: ' + missing.join('; ') + '.' : '') +
          ' Confira canal/categoria e permissões de Ver canal, Enviar mensagens, Ler histórico e Inserir links; imagens também exigem Anexar arquivos.',
      });
    }
  }
  return {
    quando: Date.now(),
    checks,
    nota: 'Consulta de permissões atuais; não publica mensagens nem altera cargos/canais.',
  };
}

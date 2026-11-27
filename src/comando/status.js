/**
 * Comando /status: definição das opções e execução.
 * Pode ajustar descrições e mensagens; preserve as permissões, limites e chamadas ao serviço.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { command } from '../command-builders.js';
import { embed } from '../utils.js';
import { isCommandEnabled } from '../command-visibility.js';

export const data = command('status', 'Veja a conexão e a configuração do bot.');

export const activity = false;

export async function execute(i, context) {
  const { client, configStore, state, membersEnabled } = context;
  const cfg = () => configStore.data;
  const enabled = (name) => isCommandEnabled(cfg(), name);
  return i.editReply({
    embeds: [
      embed(
        '🤖 Status do Taverneiro',
        `**Conexão:** online\n**Tempo de resposta:** ${client.ws.ping} ms\n\n**Promoções**\nSituação: **${cfg().promocoes.ativo && enabled('promocoes') ? 'Ativas' : 'Pausadas'}**\nIntervalo de consulta: ${cfg().promocoes.intervaloMinutos} minutos\nCanal de publicação: <#${cfg().canais.promocoes}>\nÚltima consulta: ${state.data.ultimaVerificacao ? `<t:${Math.floor(Date.parse(state.data.ultimaVerificacao) / 1000)}:R>` : 'Ainda não realizada'}\n\n**Participação e música**\nGanho de XP: **${cfg().xp?.ativo === false || !enabled('xp') ? 'Pausado' : 'Ativo'}**${cfg().canais.ranking ? ` • ranking ${enabled('ranking') ? 'em <#' + cfg().canais.ranking + '>' : 'desativado'}` : ' • quadro de ranking não configurado'}\nMúsica: **${enabled('musica') ? 'Ativa' : 'Desativada'}** • <#${cfg().canais.musica}>\n\n**Recepção e registros**\nEventos de entrada e saída: **${membersEnabled ? 'Habilitados' : 'Indisponíveis nesta configuração'}**\nBoas-vindas: **${cfg().boasVindas.ativo && enabled('boas_vindas') ? 'Ativas' : 'Pausadas'}** • <#${cfg().canais.boasVindas}>\nDespedidas: **${cfg().despedidas?.ativo && enabled('despedidas') ? 'Ativas' : 'Pausadas'}**${cfg().canais.despedidas ? ` • <#${cfg().canais.despedidas}>` : ' • canal não configurado'}\nAuditoria: **${cfg().auditoria.ativo && enabled('auditoria') ? 'Ativa' : 'Pausada'}** • <#${cfg().canais.auditoria}>\n\nIdioma: português do Brasil. Ofertas consultadas para a região Brasil.`,
      ),
    ],
  });
}

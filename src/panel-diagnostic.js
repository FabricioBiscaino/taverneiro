/**
 * Diagnóstico de acesso ao painel sem revelar credenciais.
 * Pode melhorar orientações; nunca inclua respostas completas da API ou valores do cofre.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PanelAuth, PanelAuthError } from './panel-auth.js';

export async function diagnosePanelAccess({ vault, applicationId, guildId, fetcher = fetch }) {
  const checks = [],
    add = (ok, mensagem) => checks.push({ ok, mensagem });
  try {
    if (!vault.has('bot_token')) {
      add(false, 'O cofre nao tem token do bot. Execute atalhos/instalacao/Configurar.cmd.');
      return { ok: false, checks };
    }
    let token;
    try {
      token = vault.get('bot_token');
    } catch {
      add(
        false,
        'Este usuario do Windows nao conseguiu abrir o cofre. Recadastre as credenciais com atalhos/instalacao/Configurar.cmd.',
      );
      return { ok: false, checks };
    }
    const client = new PanelAuth({ vault, applicationId, guildId, fetcher });
    const bot = await client.api('/users/@me', 'Bot ' + token);
    if (!bot.bot || bot.id !== applicationId) {
      add(false, 'O token pertence a outra aplicacao. Use o token do Taverneiro configurado.');
      return { ok: false, checks };
    }
    add(true, 'Token aceito pelo Discord e identidade do Taverneiro confirmada.');
    const guild = await client.api('/guilds/' + guildId, 'Bot ' + token);
    if (guild.id !== guildId || !Array.isArray(guild.roles)) {
      add(false, 'A resposta do servidor esta incompleta. Tente novamente mais tarde.');
      return { ok: false, checks };
    }
    add(true, 'O Taverneiro consegue acessar a comunidade configurada e consultar os cargos.');
    add(
      true,
      vault.has('oauth_client_secret')
        ? 'Client Secret cadastrado; sua validade sera verificada durante o login.'
        : 'Client Secret nao cadastrado. Aplicativos OAuth confidenciais precisam dele em atalhos/instalacao/Configurar.cmd.',
    );
    add(
      true,
      'Agora entre no painel com uma conta que tenha Administrador na Taverna. Este diagnostico nao verifica a conta pessoal.',
    );
    return { ok: true, checks };
  } catch (error) {
    add(
      false,
      error instanceof PanelAuthError
        ? error.message
        : 'Nao foi possivel concluir o diagnostico do painel. Confira a instalacao e a conexao.',
    );
    return { ok: false, checks };
  }
}

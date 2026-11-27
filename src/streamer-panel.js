/**
 * Operações autenticadas de configuração e revisão de streamers.
 * Preserve CSRF, Administrador e validações da plataforma antes de aprovar.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { StreamProviders, StreamApiError } from './streamer-providers.js';
import { newStreamerData, STREAM_SECRETS, migrateStreamers } from './streamer-settings.js';
import { reviewStreamer } from './streamer-service.js';
import { UserError } from './utils.js';
import {
  prepareStreamerApprovals,
  syncStreamerApprovals,
  streamerApprovalApi,
} from './streamer-approvals.js';
import { isCommandEnabled } from './command-visibility.js';
export function streamerPanelSnapshot(runtime) {
  const data = runtime.database.store('streamers', newStreamerData()).data,
    providers = new StreamProviders(runtime.vault);
  return {
    canalAprovacoesId: runtime.database.store('config', {}).data.streamers?.canalAprovacoesId ?? '',
    contas: Object.values(data.contas).map((a) => ({
      id: a.id,
      membroId: a.membroId,
      nomeMembro: a.nomeMembro,
      plataforma: a.plataforma,
      url: a.url,
      status: a.status,
      nome: a.nome,
      pausado: !!data.membros[a.membroId]?.pausado,
    })),
    conexoes: Object.fromEntries(['twitch', 'youtube', 'kick'].map((p) => [p, providers.ready(p)])),
    falhas: data.falhas.slice(-5),
    youtube: { ...data.youtube },
  };
}
export async function mutateStreamerPanel(runtime, body, actor, fetcher = fetch) {
  const data = runtime.database.store('streamers', newStreamerData());
  if (body.acao === 'preparar-aprovacoes') {
    const configStore = runtime.database.store('config', {});
    migrateStreamers(configStore.data);
    await prepareStreamerApprovals({
      api: streamerApprovalApi(runtime, fetcher),
      configStore,
      botId: runtime.settings.data.applicationId,
      categoryId: body.categoriaId,
    });
  } else if (body.acao === 'credenciais') {
    if (!body.valores || typeof body.valores !== 'object' || Array.isArray(body.valores))
      throw new UserError('Preencha as credenciais das plataformas.');
    const entries = Object.entries(body.valores);
    if (
      !entries.length ||
      entries.some(
        ([key, value]) =>
          !STREAM_SECRETS.includes(key) ||
          typeof value !== 'string' ||
          value.length < 8 ||
          value.length > 512 ||
          /[\s\p{C}]/u.test(value),
      )
    )
      throw new UserError(
        'Confira as credenciais: use somente os campos das plataformas, sem espaços.',
      );
    for (const [key, value] of entries) runtime.vault.set(key, value);
  } else if (body.acao === 'pausar' || body.acao === 'retomar') {
    if (typeof body.id !== 'string' || !Object.hasOwn(data.data.contas, body.id))
      throw new UserError('Cadastro não encontrado.');
    const account = data.data.contas[body.id];
    if (!account) throw new UserError('Cadastro não encontrado.');
    data.data.membros[account.membroId] ??= {};
    data.data.membros[account.membroId].pausado = body.acao === 'pausar';
    data.save();
  } else {
    try {
      await reviewStreamer(data, new StreamProviders(runtime.vault, { fetcher }), body, actor);
    } catch (error) {
      if (error instanceof StreamApiError)
        throw new UserError(
          `Não consegui validar o canal: ${error.code}. Confira a conexão da plataforma e tente novamente mais tarde.`,
        );
      throw error;
    }
  }
  const config = runtime.database.store('config', {}).data;
  migrateStreamers(config);
  if (
    config.streamers?.canalAprovacoesId &&
    config.streamers.ativo &&
    isCommandEnabled(config, 'streamer')
  ) {
    try {
      await syncStreamerApprovals({
        api: streamerApprovalApi(runtime, fetcher),
        config,
        store: data,
        botId: runtime.settings.data.applicationId,
      });
    } catch (error) {
      data.data.falhas.push({
        plataforma: 'aprovacoes',
        codigo: String(error.code ?? 'operacao').slice(0, 40),
        data: Date.now(),
      });
      data.data.falhas = data.data.falhas.slice(-20);
      data.save();
      return 'Alteração salva, mas o aviso não foi atualizado. Confira o acesso do Taverneiro e as permissões privadas do canal; o bot tentará no próximo ciclo.';
    }
  }
  return body.acao === 'preparar-aprovacoes'
    ? 'Canal privado de solicitações preparado. Recarregue o painel para atualizar a configuração exibida.'
    : 'Preferência de streamer salva. O Taverneiro aplicará os cargos e atualizará os cards no próximo ciclo.';
}

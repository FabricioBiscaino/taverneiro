import { decorateEmbed, messageText } from './message-templates.js';
/**
 * Canal privado e cartão único dos pedidos de streamer.
 * Configure a categoria no painel; preserve a privacidade e a identidade da mensagem.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { createHash } from 'node:crypto';
import { PermissionFlagsBits as P, escapeMarkdown } from 'discord.js';
import { channelPermissions } from './panel-choices.js';
import { STREAM_PLATFORMS, parseStreamerChannel } from './streamer-settings.js';
import { UserError } from './utils.js';
import { discordHeaders } from './discord-http.js';

const need = (value, message) => {
  if (!value) throw new UserError(message);
};
const snowflake = (value) => typeof value === 'string' && /^\d{17,20}$/.test(value);
const marker = (guild, bot) => `Taverneiro • solicitações de streamer • ${guild}:${bot}`;
const publication = P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.EmbedLinks;
const nonce = (value) =>
  String(BigInt('0x' + createHash('sha256').update(value).digest('hex').slice(0, 15)));
export function approvalOverwrites(guildId, botId) {
  return [
    { id: guildId, type: 0, deny: String(P.ViewChannel), allow: '0' },
    { id: botId, type: 1, deny: '0', allow: String(publication) },
  ];
}
export function privateApprovalChannel(channel, guildId, botId) {
  const rows = channel?.permission_overwrites;
  return (
    channel?.type === 0 &&
    channel.guild_id === guildId &&
    channel.topic === marker(guildId, botId) &&
    Array.isArray(rows) &&
    rows.length === 2 &&
    rows.some(
      (r) =>
        r.id === guildId &&
        r.type === 0 &&
        (BigInt(r.deny) & P.ViewChannel) !== 0n &&
        (BigInt(r.allow) & P.ViewChannel) === 0n,
    ) &&
    rows.some(
      (r) =>
        r.id === botId &&
        r.type === 1 &&
        (BigInt(r.allow) & publication) === publication &&
        (BigInt(r.deny) & publication) === 0n,
    )
  );
}
// Somente rotas oficiais construídas internamente; respostas e erros nunca incluem credenciais.
export function streamerApprovalApi(runtime, fetcher = fetch) {
  return async (path, method = 'GET', body) => {
    let response;
    try {
      response = await fetcher('https://discord.com/api/v10' + path, {
        method,
        headers: discordHeaders(runtime.settings.data.applicationId, {
          Authorization: 'Bot ' + runtime.vault.get('bot_token'),
          'Content-Type': 'application/json',
        }),
        ...(body ? { body: JSON.stringify(body) } : {}),
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
    } catch {
      throw new UserError(
        'Não consegui conectar ao Discord para atualizar as solicitações. Tente novamente.',
      );
    }
    let data = {};
    try {
      data = await response.json();
    } catch {}
    if (!response.ok) {
      const error = new UserError(
        response.status === 429
          ? `O Discord limitou esta operação. Aguarde ${Math.max(1, Math.ceil(Number(data.retry_after) || 60))} segundos.`
          : 'Não consegui preparar ou atualizar o canal de solicitações. Confira as permissões do Taverneiro.',
      );
      error.code = Number.isSafeInteger(data.code) ? data.code : response.status;
      throw error;
    }
    return data;
  };
}
export async function prepareStreamerApprovals({ api, configStore, botId, categoryId }) {
  const config = configStore.data,
    guildId = config.guildId;
  need(
    snowflake(guildId) && snowflake(botId) && snowflake(categoryId),
    'Escolha uma categoria válida desta comunidade.',
  );
  const [guild, channels, bot] = await Promise.all([
    api(`/guilds/${guildId}`),
    api(`/guilds/${guildId}/channels`),
    api(`/guilds/${guildId}/members/${botId}`),
  ]);
  const category = channels.find((ch) => ch.id === categoryId && ch.type === 4);
  need(
    category && bot.user?.id === botId && guild.id === guildId,
    'Escolha uma categoria válida desta comunidade.',
  );
  const required = P.ManageChannels | P.ManageRoles | publication;
  need(
    (channelPermissions(guild, category, botId, bot.roles) & required) === required &&
      (channelPermissions(guild, { permission_overwrites: [] }, botId, bot.roles) & required) ===
        required,
    'O Taverneiro precisa de Gerenciar canais, Gerenciar permissões, Ver canal, Enviar mensagens, Inserir links e Ler histórico no servidor e na categoria escolhida.',
  );
  let channel = channels.find((ch) => ch.id === config.streamers.canalAprovacoesId);
  channel ??= channels.find((ch) => ch.type === 0 && ch.topic === marker(guildId, botId));
  if (channel)
    need(
      channel.type === 0 && channel.topic === marker(guildId, botId),
      'O canal salvo não é o canal de solicitações criado pelo Taverneiro. Confira a configuração.',
    );
  const body = {
    name: '📋・aprovacoes-de-streamers',
    type: 0,
    parent_id: categoryId,
    topic: marker(guildId, botId),
    permission_overwrites: approvalOverwrites(guildId, botId),
  };
  const prepared = channel
    ? await api(`/channels/${channel.id}`, 'PATCH', body)
    : await api(`/guilds/${guildId}/channels`, 'POST', body);
  need(
    snowflake(prepared.id) && privateApprovalChannel(prepared, guildId, botId),
    'O Discord não confirmou as permissões privadas do canal. Nenhum pedido foi publicado.',
  );
  Object.assign(config.streamers, {
    categoriaAprovacoesId: categoryId,
    canalAprovacoesId: prepared.id,
  });
  configStore.save();
  return prepared;
}
function pendingAccounts(store) {
  return Object.values(store.data.contas)
    .filter((a) => a.status === 'pendente')
    .sort((a, b) => (b.criado ?? 0) - (a.criado ?? 0) || a.id.localeCompare(b.id));
}
export function parseApprovalButton(customId) {
  const match =
    typeof customId === 'string' &&
    customId.match(
      /^streamer-review:(aprovar|recusar):([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/,
    );
  return match ? { acao: match[1], id: match[2] } : null;
}
export function approvalCard(accounts, guildId, channelId) {
  const shown = accounts.slice(0, 10),
    safe = (value) =>
      escapeMarkdown(
        String(value ?? '')
          .replace(/@/g, '@\u200b')
          .replace(/[\p{C}]/gu, ' ')
          .slice(0, 70),
      );
  const fields = shown.map((a, index) => {
    let url = '';
    try {
      url = parseStreamerChannel(a.plataforma, a.url).url;
    } catch {}
    const date = Number.isFinite(a.criado)
      ? new Date(a.criado).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })
      : 'Data não informada';
    return {
      name: `#${index + 1} · ${safe(a.nomeMembro)} • ${STREAM_PLATFORMS[a.plataforma] ?? 'Plataforma'}`,
      value: `Membro: ${snowflake(a.membroId) ? `<@${a.membroId}> · ${a.membroId}` : 'Não informado'}\n${a.username ? 'Usuário: ' + safe(a.username) + '\n' : ''}Canal informado: ${url || 'Confira o cadastro no painel'}\nData da solicitação: ${date}`,
      inline: false,
    };
  });
  const components = [];
  for (let start = 0; start < shown.length; start += 2) {
    const buttons = [];
    for (let index = start; index < Math.min(start + 2, shown.length); index++) {
      const a = shown[index];
      if (!parseApprovalButton('streamer-review:aprovar:' + a.id)) continue;
      buttons.push(
        {
          type: 2,
          style: 3,
          label: `Aprovar #${index + 1}`,
          custom_id: 'streamer-review:aprovar:' + a.id,
        },
        {
          type: 2,
          style: 4,
          label: `Rejeitar #${index + 1}`,
          custom_id: 'streamer-review:recusar:' + a.id,
        },
      );
    }
    if (buttons.length) components.push({ type: 1, components: buttons });
  }
  return {
    content: messageText(
      'aprovacoes_resumo',
      accounts.length
        ? `📋 **${accounts.length} solicitaç${accounts.length === 1 ? 'ão pendente' : 'ões pendentes'} de aprovação de streamer.**`
        : '✅ **Nenhuma solicitação de streamer pendente.**',
    ),
    embeds: [
      decorateEmbed(
        {
          title: '📋 Aprovação de streamers',
          color: accounts.length ? 0xf0b35b : 0x70dac4,
          description:
            '**Analisar uma solicitação**\nConfira a plataforma, o link e a propriedade do canal. Depois, use **Aprovar #n** ou **Rejeitar #n**, conforme o número do pedido.\n\n**Acesso da equipe**\nSomente administradores e o dono do servidor podem decidir. Todos os cadastros também estão em **Painel → Streamers → Cadastros e aprovação**.',
          author: {
            name: 'Taverneiro',
            url: `https://discord.com/channels/${guildId}/${channelId}`,
          },
          fields,
          footer: {
            text: `${shown.length} de ${accounts.length} pedidos • mais recentes primeiro • horário de Brasília • todos os cadastros no painel`,
          },
        },
        'aprovacoes_streamer',
      ),
    ],
    components,
    allowed_mentions: { parse: [] },
  };
}
export async function syncStreamerApprovals({ api, config, store, botId, enabled = () => true }) {
  if (!enabled() || !config.streamers?.canalAprovacoesId) return false;
  const channelId = config.streamers.canalAprovacoesId,
    guildId = config.guildId;
  need(
    snowflake(guildId) && snowflake(botId) && snowflake(channelId),
    'Confira o servidor e o canal de solicitações configurados.',
  );
  const channel = await api(`/channels/${channelId}`);
  need(
    privateApprovalChannel(channel, guildId, botId),
    'O canal de solicitações deixou de ser exclusivo dos administradores. Use Criar ou ajustar canal privado no painel antes de publicar novos pedidos.',
  );
  const board = (store.data.aprovacoes ??= { canal: channelId, geracao: 0 });
  if (board.canal !== channelId)
    Object.assign(board, {
      canal: channelId,
      mensagem: null,
      hash: null,
      pendente: false,
      geracao: (board.geracao ?? 0) + 1,
    });
  const payload = approvalCard(pendingAccounts(store), guildId, channelId),
    hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  let message;
  if (board.mensagem) {
    try {
      message = await api(`/channels/${channelId}/messages/${board.mensagem}`);
    } catch (error) {
      if (error.code !== 10008) throw error;
      Object.assign(board, { mensagem: null, hash: null, geracao: (board.geracao ?? 0) + 1 });
      store.save();
    }
    if (message)
      need(
        message.author?.id === botId,
        'A mensagem de solicitações salva não pertence ao Taverneiro.',
      );
  }
  if (message && board.hash === hash) return false;
  if (!message && board.pendente) {
    // Recupera um envio que chegou ao Discord mas cuja resposta não chegou ao bot.
    const recent = await api(`/channels/${channelId}/messages?limit=100`);
    message = recent.find(
      (m) =>
        m.author?.id === botId &&
        m.embeds?.some((e) => e.author?.url === payload.embeds[0].author.url),
    );
  }
  if (!enabled() || config.streamers.canalAprovacoesId !== channelId) return false;
  // Revalida a privacidade imediatamente antes da publicação.
  need(
    privateApprovalChannel(await api(`/channels/${channelId}`), guildId, botId),
    'As permissões do canal mudaram. Ajuste o canal privado pelo painel.',
  );
  if (!enabled() || config.streamers.canalAprovacoesId !== channelId) return false;
  if (message) await api(`/channels/${channelId}/messages/${message.id}`, 'PATCH', payload);
  else {
    board.pendente = true;
    store.save();
    message = await api(`/channels/${channelId}/messages`, 'POST', {
      ...payload,
      nonce: nonce(`streamer-approvals:${guildId}:${channelId}:${board.geracao ?? 0}`),
      enforce_nonce: true,
    });
  }
  Object.assign(board, { mensagem: message.id, hash, pendente: false });
  store.save();
  return true;
}

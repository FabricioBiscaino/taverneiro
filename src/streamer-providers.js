/**
 * Consultas às APIs oficiais de Twitch, YouTube e Kick.
 * Cadastre as credenciais pelo painel; preserve limites, prazos e tratamento de falhas.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { UserError } from './utils.js';
export class StreamApiError extends Error {
  constructor(platform, code, retry = 60000) {
    super(`Integração ${platform}: ${code}.`);
    this.code = code;
    this.retry = retry;
  }
}
export class StreamProviders {
  constructor(vault, { fetcher = fetch, clock = Date.now } = {}) {
    this.vault = vault;
    this.fetcher = fetcher;
    this.clock = clock;
    this.tokens = new Map();
    this.blocked = new Map();
  }
  ready(platform) {
    return platform === 'youtube'
      ? this.vault.has('youtube_api_key')
      : this.vault.has(platform + '_client_id') && this.vault.has(platform + '_client_secret');
  }
  async request(platform, url, options = {}) {
    if ((this.blocked.get(platform) ?? 0) > this.clock())
      throw new StreamApiError(platform, 'AGUARDANDO_LIMITE');
    try {
      const response = await this.fetcher(url, {
        ...options,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) {
        const retry = Math.max(
          60000,
          Math.min(3600000, Number(response.headers?.get('Retry-After') ?? 60) * 1000 || 60000),
        );
        if ([429, 403].includes(response.status)) this.blocked.set(platform, this.clock() + retry);
        if (response.status === 401) this.tokens.delete(platform);
        throw new StreamApiError(platform, 'HTTP_' + response.status, retry);
      }
      const content = await response.text();
      if (content.length > 2e6) throw new StreamApiError(platform, 'RESPOSTA_GRANDE');
      return JSON.parse(content);
    } catch (error) {
      if (error instanceof StreamApiError) throw error;
      throw new StreamApiError(platform, 'CONEXAO');
    }
  }
  async headers(platform) {
    if (!this.ready(platform))
      throw new UserError(`Configure a conexão ${platform} no painel antes de aprovar este canal.`);
    let token = this.tokens.get(platform);
    if (!token || token.expires < this.clock()) {
      const body = new URLSearchParams({
        client_id: this.vault.get(platform + '_client_id'),
        client_secret: this.vault.get(platform + '_client_secret'),
        grant_type: 'client_credentials',
      });
      const data = await this.request(
        platform,
        platform === 'twitch'
          ? 'https://id.twitch.tv/oauth2/token'
          : 'https://id.kick.com/oauth/token',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: body.toString(),
        },
      );
      if (typeof data.access_token !== 'string' || !data.access_token)
        throw new StreamApiError(platform, 'TOKEN_INVALIDO');
      token = {
        value: data.access_token,
        expires: this.clock() + Math.max(30, Number(data.expires_in ?? 3600) - 60) * 1000,
      };
      this.tokens.set(platform, token);
    }
    return {
      Authorization: 'Bearer ' + token.value,
      ...(platform === 'twitch' ? { 'Client-Id': this.vault.get('twitch_client_id') } : {}),
    };
  }
  async youtube(path, params) {
    if (!this.ready('youtube'))
      throw new UserError('Configure a chave da API do YouTube no painel.');
    return this.request(
      'youtube',
      'https://www.googleapis.com/youtube/v3/' +
        path +
        '?' +
        new URLSearchParams({ ...params, key: this.vault.get('youtube_api_key') }),
    );
  }
  async resolve(account) {
    const p = account.plataforma,
      input = account.identificador;
    let item;
    if (p === 'youtube') {
      const data = await this.youtube('channels', {
        part: 'id,snippet',
        ...(input.startsWith('@') ? { forHandle: input } : { id: input }),
      });
      item = data.items?.[0];
      if (item)
        return {
          externoId: item.id,
          nome: String(item.snippet?.title ?? input).slice(0, 100),
          url: 'https://www.youtube.com/channel/' + item.id,
        };
    } else {
      const headers = await this.headers(p);
      const data = await this.request(
        p,
        p === 'twitch'
          ? 'https://api.twitch.tv/helix/users?login=' + encodeURIComponent(input)
          : 'https://api.kick.com/public/v1/channels?slug=' + encodeURIComponent(input),
        { headers },
      );
      item = data.data?.[0];
      const id = p === 'twitch' ? item?.id : item?.broadcaster_user_id;
      if (id && /^\d+$/.test(String(id)))
        return {
          externoId: String(id),
          nome: String(item.display_name ?? item.slug ?? input).slice(0, 100),
          url: account.url,
        };
    }
    throw new UserError(
      'Canal não encontrado pela API oficial. Confira o endereço antes de aprovar.',
    );
  }
  async pollMany(platform, accounts) {
    const results = new Map(),
      headers = await this.headers(platform);
    for (let offset = 0; offset < accounts.length; offset += 50) {
      const chunk = accounts.slice(offset, offset + 50),
        params = new URLSearchParams();
      for (const a of chunk)
        params.append(platform === 'twitch' ? 'user_id' : 'broadcaster_user_id', a.externoId);
      if (platform === 'twitch') params.set('first', '100');
      const data = await this.request(
        platform,
        (platform === 'twitch'
          ? 'https://api.twitch.tv/helix/streams?'
          : 'https://api.kick.com/public/v1/channels?') + params,
        { headers },
      );
      if (!Array.isArray(data.data)) throw new StreamApiError(platform, 'FORMATO_INVALIDO');
      for (const a of chunk) {
        const found = data.data.find(
          (row) =>
            String(platform === 'twitch' ? row.user_id : row.broadcaster_user_id) === a.externoId,
        );
        // Twitch lista somente lives. Kick deve devolver o canal e um estado explícito.
        if (platform === 'kick' && (!found || typeof found.stream?.is_live !== 'boolean')) continue;
        const live = platform === 'twitch' ? !!found : found.stream.is_live;
        results.set(a.id, {
          live,
          titulo: String(found?.title ?? found?.stream_title ?? '').slice(0, 180),
          jogo: String(found?.game_name ?? found?.category?.name ?? '').slice(0, 100),
          inicio: String(found?.started_at ?? found?.stream?.start_time ?? ''),
          imagem: String(found?.thumbnail_url ?? found?.stream?.thumbnail ?? '')
            .replace('{width}', '960')
            .replace('{height}', '540'),
          url: a.url,
        });
      }
    }
    return results;
  }
  async youtubeState(account, discover) {
    let id = account.estado?.videoId;
    if (!id && !discover) return null;
    if (!id) {
      const data = await this.youtube('search', {
        part: 'id',
        channelId: account.externoId,
        eventType: 'live',
        type: 'video',
        maxResults: '1',
      });
      if (!Array.isArray(data.items)) throw new StreamApiError('youtube', 'FORMATO_INVALIDO');
      id = data.items[0]?.id?.videoId;
      if (!id) return { live: false, url: account.url };
    }
    if (!/^[\w-]{11}$/.test(id)) throw new StreamApiError('youtube', 'VIDEO_INVALIDO');
    const data = await this.youtube('videos', { part: 'snippet,liveStreamingDetails', id });
    if (!Array.isArray(data.items)) throw new StreamApiError('youtube', 'FORMATO_INVALIDO');
    const video = data.items[0],
      live =
        !!video &&
        video.snippet?.channelId === account.externoId &&
        video.snippet?.liveBroadcastContent === 'live' &&
        !video.liveStreamingDetails?.actualEndTime;
    return {
      live,
      videoId: live ? id : null,
      titulo: String(video?.snippet?.title ?? '').slice(0, 180),
      jogo: 'Transmissão no YouTube',
      imagem: String(video?.snippet?.thumbnails?.high?.url ?? ''),
      inicio: video?.liveStreamingDetails?.actualStartTime ?? '',
      url: live ? 'https://www.youtube.com/watch?v=' + id : account.url,
    };
  }
}

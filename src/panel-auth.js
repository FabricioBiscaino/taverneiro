/**
 * Login OAuth, sessão, limites do Discord e conferência de Administrador.
 * Segurança: não substitua a consulta de cargos por um valor enviado pelo navegador.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { randomBytes, createHash, timingSafeEqual } from 'node:crypto';
import { discordHeaders } from './discord-http.js';

const digest = (value) => createHash('sha256').update(String(value)).digest('hex');
export const equalSecret = (a, b) =>
  typeof a === 'string' &&
  typeof b === 'string' &&
  Buffer.byteLength(a) === Buffer.byteLength(b) &&
  timingSafeEqual(Buffer.from(a), Buffer.from(b));
export function cookies(header = '') {
  return Object.fromEntries(
    header
      .split(';')
      .map((p) => p.trim().split('='))
      .filter((p) => p.length === 2),
  );
}
export class PanelAuthError extends Error {
  constructor(message, status = 401, { invalidate = true, retryAfter = 0 } = {}) {
    super(message);
    this.status = status;
    this.invalidate = invalidate;
    this.retryAfter = retryAfter;
  }
}
// SEGURANÇA: Administrador é uma permissão real do Discord, nunca um nome de cargo.
export function administrator(guild, member, user) {
  if (member?.user?.id !== user || !Array.isArray(member.roles)) return false;
  if (guild.owner_id === user) return true;
  return (
    guild.roles?.some(
      (role) => member.roles.includes(role.id) && (BigInt(role.permissions) & 8n) === 8n,
    ) ?? false
  );
}
export class PanelAuth {
  constructor({
    vault,
    applicationId,
    guildId,
    origin = 'http://127.0.0.1:8765',
    fetcher = fetch,
    clock = Date.now,
    wait = (ms) => new Promise((done) => setTimeout(done, ms)),
  }) {
    Object.assign(this, { vault, applicationId, guildId, origin, fetcher, clock, wait });
    this.flows = new Map();
    this.sessions = new Map();
    this.cooldowns = new Map();
    this.requests = new Map();
    this.buckets = new Map();
  }
  clean() {
    for (const [k, v] of this.flows) if (v.expires < this.clock()) this.flows.delete(k);
    for (const [k, v] of this.sessions) if (v.expires < this.clock()) this.sessions.delete(k);
  }
  async api(path, authorization) {
    const key = digest(authorization) + ':' + path;
    if (this.requests.has(key)) return this.requests.get(key);
    const task = this.request(path, authorization);
    this.requests.set(key, task);
    try {
      return await task;
    } finally {
      if (this.requests.get(key) === task) this.requests.delete(key);
    }
  }
  async request(path, authorization) {
    const bot = authorization.startsWith('Bot '),
      phase =
        path === '/users/@me'
          ? 'IDENTIDADE'
          : /\/members\/[^/]+$|\/member$/.test(path)
            ? 'MEMBRO'
            : 'SERVIDOR';
    const credential = digest(authorization),
      route = credential + ':' + path;
    const limited = (seconds) =>
      new PanelAuthError(
        `O Discord limitou as consultas. Aguarde ${Math.max(1, Math.ceil(seconds))} segundos antes de tentar novamente. Referência: ${bot ? 'BOT' : 'USUARIO'}_${phase}_429.`,
        503,
        { invalidate: false, retryAfter: Math.max(1, Math.ceil(seconds)) },
      );
    for (const [key, deadline] of this.cooldowns)
      if (deadline <= this.clock()) this.cooldowns.delete(key);
    for (let attempt = 0; attempt < 2; attempt++) {
      const deadline = Math.max(
        this.cooldowns.get(route) ?? 0,
        this.cooldowns.get(this.buckets.get(route)) ?? 0,
        this.cooldowns.get(credential + ':*') ?? 0,
      );
      if (deadline > this.clock()) throw limited((deadline - this.clock()) / 1000);
      let response;
      try {
        response = await this.fetcher('https://discord.com/api/v10' + path, {
          headers: discordHeaders(this.applicationId, { Authorization: authorization }),
          redirect: 'error',
          signal: AbortSignal.timeout(8000),
        });
      } catch {
        throw new PanelAuthError(
          `Não consegui conectar ao Discord. Confira a internet da hospedagem e tente novamente. Referência: ${bot ? 'BOT' : 'USUARIO'}_${phase}_REDE.`,
          503,
          { invalidate: false },
        );
      }
      const bucket = response.headers?.get?.('X-RateLimit-Bucket');
      const bucketKey = bucket
        ? credential + ':bucket:' + (path.match(/^\/guilds\/([^/]+)/)?.[1] ?? '') + ':' + bucket
        : null;
      if (bucketKey) this.buckets.set(route, bucketKey);
      if (response.headers?.get?.('X-RateLimit-Remaining') === '0') {
        const reset = Number(response.headers?.get?.('X-RateLimit-Reset-After'));
        if (Number.isFinite(reset) && reset > 0)
          this.cooldowns.set(bucketKey ?? route, this.clock() + reset * 1000);
      }
      if (response.ok) {
        try {
          return await response.json();
        } catch {
          throw new PanelAuthError(
            'O Discord enviou uma resposta incompleta. Tente novamente em alguns instantes.',
            503,
            { invalidate: false },
          );
        }
      }
      let body = {};
      try {
        body = await response.json();
      } catch {}
      const code = Number.isSafeInteger(body?.code) ? body.code : null;
      const reference = `${bot ? 'BOT' : 'USUARIO'}_${phase}_HTTP${response.status}${code == null ? '' : '_D' + code}`;
      if (response.status === 429) {
        const hint = Number(response.headers?.get?.('Retry-After') ?? body?.retry_after),
          seconds = Number.isFinite(hint) && hint > 0 ? hint : 60;
        this.cooldowns.set(
          body?.global === true || response.headers?.get?.('X-RateLimit-Global') === 'true'
            ? credential + ':*'
            : (bucketKey ?? route),
          this.clock() + seconds * 1000,
        );
        if (attempt === 0 && seconds <= 2) {
          await this.wait(Math.ceil(seconds * 1000) + 5);
          continue;
        }
        throw limited(seconds);
      }
      let message,
        status = 503,
        invalidate = false;
      if (code === 40333)
        message =
          'O Discord bloqueou a conexão desta hospedagem. Confira a conexão e a identificação do aplicativo; não altere seus cargos para resolver esse bloqueio.';
      else if (response.status >= 500)
        message =
          'O Discord está temporariamente indisponível. Tente novamente em alguns instantes.';
      else if (bot && response.status === 401)
        message =
          'O Discord recusou o token do bot. Abra atalhos/instalacao/Configurar.cmd e cadastre o token atual do Taverneiro.';
      else if (bot && phase === 'MEMBRO' && response.status === 404 && code === 10007) {
        message =
          'Não consegui confirmar sua participação na Taverna. Entre com uma conta que pertença à comunidade configurada.';
        status = 403;
        invalidate = true;
      } else if (bot && [403, 404].includes(response.status))
        message =
          'O Taverneiro não conseguiu acessar a Taverna configurada. Confira se o bot está instalado nessa comunidade e se o identificador do servidor está correto.';
      else if (!bot && response.status === 401) {
        message = 'Sua autorização no Discord expirou ou foi revogada. Entre novamente.';
        status = 401;
        invalidate = true;
      } else if (!bot && code === 50026) {
        message =
          'A autorização não permite consultar sua participação. Entre novamente e autorize a identificação e a consulta de membro.';
        status = 401;
        invalidate = true;
      } else if (!bot && phase === 'MEMBRO' && [403, 404].includes(response.status)) {
        message =
          'Não consegui confirmar sua participação na Taverna. Entre com uma conta que pertença à comunidade configurada e autorize a consulta de membro.';
        status = 403;
        invalidate = true;
      } else
        message =
          'O Discord recusou a consulta de acesso. Use a referência abaixo para identificar a etapa que falhou.';
      throw new PanelAuthError(message + ' Referência: ' + reference + '.', status, { invalidate });
    }
  }
  // Login: state vincula o navegador; PKCE vincula a troca do código. Preserve os dois.
  begin() {
    this.clean();
    if (this.flows.size >= 100)
      throw new PanelAuthError('Muitas tentativas de entrada. Aguarde alguns minutos.', 429);
    if (!this.vault.has('bot_token'))
      throw new PanelAuthError(
        'Execute atalhos/instalacao/Configurar.cmd na hospedagem para cadastrar o token no cofre.',
        503,
      );
    const state = randomBytes(32).toString('base64url'),
      binding = randomBytes(32).toString('base64url'),
      verifier = randomBytes(48).toString('base64url');
    this.flows.set(digest(state), {
      binding: digest(binding),
      verifier,
      expires: this.clock() + 5 * 60000,
    });
    const url = new URL('https://discord.com/oauth2/authorize');
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: this.applicationId,
      redirect_uri: this.origin + '/oauth/callback',
      scope: 'identify',
      state,
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      code_challenge_method: 'S256',
      prompt: 'consent',
    }).toString();
    return {
      url: url.href,
      cookie: `taverna_oauth=${binding}; HttpOnly; SameSite=Lax; Path=/; Max-Age=300${this.origin.startsWith('https:') ? '; Secure' : ''}`,
    };
  }
  async callback(url, cookieHeader) {
    const state = url.searchParams.get('state') ?? '',
      binding = cookies(cookieHeader).taverna_oauth ?? '',
      flow = this.flows.get(digest(state));
    if (!flow || flow.expires < this.clock() || !equalSecret(flow.binding, digest(binding)))
      throw new PanelAuthError(
        'A entrada expirou ou não pertence a este navegador. Tente entrar novamente.',
      );
    this.flows.delete(digest(state));
    if (url.searchParams.get('error'))
      throw new PanelAuthError('A autorização no Discord não foi concluída.');
    const issuer = url.searchParams.get('iss');
    if (issuer && issuer !== 'https://discord.com')
      throw new PanelAuthError('Origem da autorização não reconhecida.');
    const code = url.searchParams.get('code');
    if (!code || code.length > 1024) throw new PanelAuthError('Código de autorização inválido.');
    const form = new URLSearchParams({
      client_id: this.applicationId,
      grant_type: 'authorization_code',
      code,
      redirect_uri: this.origin + '/oauth/callback',
      code_verifier: flow.verifier,
    });
    const clientSecret = this.vault.get('oauth_client_secret');
    if (clientSecret) form.set('client_secret', clientSecret);
    let response;
    try {
      response = await this.fetcher('https://discord.com/api/oauth2/token', {
        method: 'POST',
        headers: discordHeaders(this.applicationId, {
          'Content-Type': 'application/x-www-form-urlencoded',
        }),
        body: form,
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
      });
    } catch {
      throw new PanelAuthError(
        'Não consegui conectar ao Discord para concluir a entrada. Confira a internet da hospedagem.',
        503,
        { invalidate: false },
      );
    }
    if (!response.ok)
      throw new PanelAuthError(
        'O Discord recusou a entrada. Confira a URL de retorno e o Client Secret em atalhos/instalacao/Configurar.cmd.',
        401,
      );
    const credentials = await response.json();
    if (
      typeof credentials.access_token !== 'string' ||
      credentials.token_type?.toLowerCase() !== 'bearer' ||
      !credentials.scope?.split(' ').includes('identify')
    )
      throw new PanelAuthError('Autorize a identificação da sua conta para continuar.');
    const session = {
      token: credentials.access_token,
      user: await this.api('/users/@me', 'Bearer ' + credentials.access_token),
      expires:
        this.clock() + Math.min(20 * 60000, Number(credentials.expires_in) * 1000 || 20 * 60000),
      csrf: randomBytes(32).toString('hex'),
      verified: 0,
    };
    await this.verify(session);
    this.clean();
    if (this.sessions.size >= 50) this.sessions.delete(this.sessions.keys().next().value);
    const id = randomBytes(32).toString('base64url');
    this.sessions.set(digest(id), session);
    return {
      session,
      cookies: [
        `taverna_session=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1200${this.origin.startsWith('https:') ? '; Secure' : ''}`,
        'taverna_oauth=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' +
          (this.origin.startsWith('https:') ? '; Secure' : ''),
      ],
    };
  }
  // Consulte os cargos atuais no servidor configurado antes de autorizar alterações.
  async verify(session) {
    if (session.verifying) return session.verifying;
    const task = (async () => {
      const [member, guild] = await Promise.all([
        // A identidade vem do OAuth; os cargos atuais são consultados pelo bot da comunidade.
        this.api(
          `/guilds/${this.guildId}/members/${session.user.id}`,
          'Bot ' + this.vault.get('bot_token'),
        ),
        this.api(`/guilds/${this.guildId}`, 'Bot ' + this.vault.get('bot_token')),
      ]);
      if (session.user.bot || !administrator(guild, member, session.user.id))
        throw new PanelAuthError(
          'Acesso restrito a membros da Taverna com permissão Administrador.',
          403,
        );
      session.verified = this.clock();
      return session;
    })();
    session.verifying = task;
    try {
      return await task;
    } finally {
      if (session.verifying === task) session.verifying = null;
    }
  }
  async require(cookieHeader, force = false) {
    const id = cookies(cookieHeader).taverna_session ?? '',
      key = digest(id),
      session = this.sessions.get(key);
    if (!session || session.expires <= this.clock()) {
      this.sessions.delete(key);
      throw new PanelAuthError('Entre com sua conta do Discord para acessar o painel.');
    }
    try {
      if (force || this.clock() - session.verified >= 30000) await this.verify(session);
    } catch (error) {
      if (error.invalidate !== false) this.sessions.delete(key);
      throw error;
    }
    return session;
  }
  logout(cookieHeader) {
    this.sessions.delete(digest(cookies(cookieHeader).taverna_session ?? ''));
  }
}

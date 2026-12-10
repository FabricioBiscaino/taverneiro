/** Cliente GitHub somente leitura. Credenciais nunca acompanham redirecionamentos para outros hosts. */
import { UserError } from './utils.js';
import packageTools from '../scripts/atualizador-pacote.cjs';
const { compare, MAX_ZIP } = packageTools;
export function repository(value) {
  let name = String(value ?? '')
    .trim()
    .replace(/^https:\/\/github\.com\//i, '')
    .replace(/\/$/, '');
  if (name === '') return '';
  if (
    !/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/.test(name) ||
    name.split('/').some((p) => ['.', '..'].includes(p)) ||
    name.endsWith('.git')
  )
    throw new UserError(
      'Confira o repositório: use usuario/repositorio, sem parâmetros ou caminhos extras.',
    );
  return name;
}
async function limited(response, max) {
  if (Number(response.headers?.get('content-length')) > max)
    throw new UserError('Confira o tamanho do arquivo publicado no GitHub.');
  const chunks = [];
  let bytes = 0;
  if (response.body) {
    for await (const chunk of response.body) {
      const part = Buffer.from(chunk);
      if ((bytes += part.length) > max)
        throw new UserError('Confira o arquivo: tamanho acima do limite do atualizador.');
      chunks.push(part);
    }
  } else {
    const part = Buffer.from(await response.arrayBuffer());
    if (part.length > max) throw new UserError('Confira o tamanho do arquivo.');
    chunks.push(part);
  }
  return Buffer.concat(chunks);
}
export class GithubUpdates {
  constructor({
    fetcher = fetch,
    token = () => '',
    clock = Date.now,
    assetName = (v) => 'atualizacao-completa-2.x-para-' + v + '.zip',
  } = {}) {
    this.fetcher = fetcher;
    this.token = token;
    this.clock = clock;
    this.assetName = assetName;
    this.blockedUntil = 0;
  }
  async request(url, accept = 'application/vnd.github+json') {
    if (this.blockedUntil > this.clock())
      throw new UserError(
        'O GitHub limitou as consultas. Aguarde ' +
          Math.ceil((this.blockedUntil - this.clock()) / 1000) +
          ' segundos.',
      );
    const authorization = this.token();
    let response;
    try {
      response = await this.fetcher(url, {
        headers: {
          'User-Agent': 'Taverneiro-updater',
          'X-GitHub-Api-Version': '2022-11-28',
          Accept: accept,
          ...(authorization ? { Authorization: 'Bearer ' + authorization } : {}),
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(20000),
      });
    } catch {
      throw new UserError('Não consegui consultar o GitHub. Confira a conexão da hospedagem.');
    }
    if (
      response.status === 429 ||
      (response.status === 403 && response.headers?.get('x-ratelimit-remaining') === '0')
    ) {
      const retry = Number(response.headers?.get('retry-after')),
        reset = Number(response.headers?.get('x-ratelimit-reset')) * 1000;
      this.blockedUntil = Math.min(
        this.clock() + 86400000,
        Math.max(
          this.clock() + 60000,
          Number.isFinite(retry) ? this.clock() + retry * 1000 : 0,
          Number.isFinite(reset) ? reset : 0,
        ),
      );
      throw new UserError(
        'O GitHub limitou as consultas. Aguarde ' +
          Math.ceil((this.blockedUntil - this.clock()) / 1000) +
          ' segundos.',
      );
    }
    return response;
  }
  async latest(repo, currentVersion) {
    repo = repository(repo);
    if (!repo)
      throw new UserError(
        'Configure o repositório GitHub no painel antes de verificar atualizações.',
      );
    const response = await this.request(
      'https://api.github.com/repos/' + repo + '/releases/latest',
    );
    if (response.status !== 200)
      throw new UserError(
        'Confira o repositório e o acesso ao GitHub. Publique uma Release estável; em repositório privado, use um token com Contents: leitura.',
      );
    let release;
    try {
      release = JSON.parse((await limited(response, 512 * 1024)).toString('utf8'));
    } catch (error) {
      if (error instanceof UserError) throw error;
      throw new UserError('O GitHub retornou uma versão inválida.');
    }
    if (!Number.isSafeInteger(release.id) || release.id <= 0 || release.draft || release.prerelease)
      throw new UserError('Confira a Release: somente versões estáveis publicadas são aceitas.');
    let version;
    try {
      packageTools.version(release.tag_name);
      version = release.tag_name.replace(/^v/, '');
    } catch {
      throw new UserError('Confira a tag da Release: use v3.4.0, sem versões de teste.');
    }
    const expected = this.assetName(version),
      assets = (release.assets ?? []).filter((a) => a.name === expected);
    const asset = assets.length === 1 ? assets[0] : null;
    const available = compare(version, currentVersion) > 0;
    if (
      available &&
      (!asset ||
        !Number.isSafeInteger(asset.id) ||
        asset.id <= 0 ||
        !Number.isSafeInteger(asset.size) ||
        asset.size <= 0 ||
        asset.size > MAX_ZIP ||
        !/^sha256:[a-f0-9]{64}$/.test(asset.digest ?? ''))
    )
      throw new UserError(
        'Confira a Release: anexe ' +
          expected +
          ' com digest SHA-256 disponível no GitHub (máximo de 25 MB).',
      );
    return {
      id: release.id,
      repo,
      versao: version,
      disponivel: available,
      notas: String(release.body ?? 'Sem notas desta versão.').slice(0, 16000),
      publicada: release.published_at ?? null,
      url: 'https://github.com/' + repo + '/releases/tag/' + encodeURIComponent(release.tag_name),
      asset: asset
        ? { id: asset.id, nome: asset.name, bytes: asset.size, sha256: asset.digest?.slice(7) }
        : null,
    };
  }
  async download(release) {
    let response = await this.request(
      'https://api.github.com/repos/' +
        repository(release.repo) +
        '/releases/assets/' +
        release.asset.id,
      'application/octet-stream',
    );
    for (let n = 0; [301, 302, 303, 307, 308].includes(response.status); n++) {
      if (n >= 4) throw new UserError('Confira o pacote: redirecionamentos demais no download.');
      let url;
      try {
        url = new URL(response.headers.get('location'));
      } catch {
        throw new UserError('Confira o endereço do pacote no GitHub.');
      }
      if (
        url.protocol !== 'https:' ||
        url.username ||
        url.password ||
        url.port ||
        ![
          'github.com',
          'objects.githubusercontent.com',
          'release-assets.githubusercontent.com',
        ].includes(url.hostname)
      )
        throw new UserError('Confira o pacote: destino de download não autorizado.');
      try {
        response = await this.fetcher(url.href, {
          headers: { 'User-Agent': 'Taverneiro-updater', Accept: 'application/octet-stream' },
          redirect: 'manual',
          signal: AbortSignal.timeout(20000),
        });
      } catch {
        throw new UserError('Não consegui baixar o pacote de atualização.');
      }
    }
    if (response.status !== 200)
      throw new UserError(
        'Não consegui baixar o pacote da Release. Confira o acesso ao repositório.',
      );
    const bytes = await limited(response, MAX_ZIP);
    if (bytes.length !== release.asset.bytes || packageTools.sha(bytes) !== release.asset.sha256)
      throw new UserError('Confira o pacote: tamanho ou SHA-256 não corresponde à Release.');
    return bytes;
  }
}

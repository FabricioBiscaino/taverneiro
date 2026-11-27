/**
 * Padrões, limites e validação de links de streamers.
 * Os padrões atendem novos campos; preferências atuais são mantidas no SQLite.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { PermissionFlagsBits as P } from 'discord.js';
import { UserError } from './utils.js';
export const STREAM_PLATFORMS = Object.freeze({
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
});
// Intervalos e canais são configurados pelo painel; estes valores preenchem somente campos novos.
export const STREAM_DEFAULTS = Object.freeze({
  ativo: true,
  canalId: '',
  categoriaAprovacoesId: '',
  canalAprovacoesId: '',
  cargoPermanenteId: '',
  cargoAoVivoId: '',
  cargoAvisosId: '',
  mencionarPrimeiroCard: false,
  intervaloSegundos: 120,
  youtubeIntervaloMinutos: 30,
  youtubePesquisasDiarias: 80,
  expirarEstadoMinutos: 15,
});
// Somente nomes de campos, nunca valores reais. Os valores ficam no cofre criptografado.
export const STREAM_SECRETS = Object.freeze([
  'twitch_client_id',
  'twitch_client_secret',
  'youtube_api_key',
  'kick_client_id',
  'kick_client_secret',
]);
export const newStreamerData = () => ({
  versao: 1,
  contas: {},
  membros: {},
  cards: {},
  cargos: {},
  youtube: {},
  aprovacoes: {},
  falhas: [],
});
export function migrateStreamers(config) {
  config.streamers = { ...STREAM_DEFAULTS, ...config.streamers };
}
const allowedPermissions =
  P.ViewChannel |
  P.SendMessages |
  P.ReadMessageHistory |
  P.EmbedLinks |
  P.AttachFiles |
  P.AddReactions |
  P.UseApplicationCommands |
  P.Connect |
  P.Speak |
  P.Stream |
  P.UseVAD |
  P.ChangeNickname |
  P.CreatePublicThreads |
  P.SendMessagesInThreads |
  P.UseExternalEmojis |
  P.UseExternalStickers;
export function commonStreamerRole(role, guildId) {
  try {
    return (
      !!role &&
      role.id !== guildId &&
      !role.managed &&
      (BigInt(role.permissions?.bitfield ?? role.permissions ?? 0) & ~allowedPermissions) === 0n
    );
  } catch {
    return false;
  }
}
export function parseStreamerChannel(platform, input) {
  if (!Object.hasOwn(STREAM_PLATFORMS, platform) || typeof input !== 'string' || input.length > 200)
    throw new UserError('Escolha Twitch, YouTube ou Kick e informe o link do seu canal.');
  let name = input.trim();
  if (name.includes('://')) {
    let url;
    try {
      url = new URL(name);
    } catch {
      throw new UserError('Confira o link do canal.');
    }
    const hosts = {
      twitch: ['twitch.tv', 'www.twitch.tv'],
      kick: ['kick.com', 'www.kick.com'],
      youtube: ['youtube.com', 'www.youtube.com'],
    };
    if (
      url.protocol !== 'https:' ||
      url.username ||
      url.password ||
      url.port ||
      !hosts[platform].includes(url.hostname) ||
      url.search ||
      url.hash
    )
      throw new UserError(
        'Use somente o endereço HTTPS do canal na plataforma escolhida, sem parâmetros.',
      );
    try {
      name = decodeURIComponent(url.pathname).replace(/^\/+|\/+$/g, '');
    } catch {
      throw new UserError('Confira o endereço do canal.');
    }
  }
  if (platform === 'youtube') {
    name = name.replace(/^channel\//, '');
    if (/^UC[\w-]{22}$/.test(name))
      return {
        plataforma: platform,
        identificador: name,
        url: 'https://www.youtube.com/channel/' + name,
      };
    if (/^@[\p{L}\p{N}_.-]{3,30}$/u.test(name))
      return { plataforma: platform, identificador: name, url: 'https://www.youtube.com/' + name };
    throw new UserError('No YouTube, informe o @handle ou o link /channel/UC… do canal.');
  }
  name = name.replace(/^@/, '').toLowerCase();
  if (
    !(platform === 'twitch' ? /^[a-z0-9_]{1,25}$/ : /^[a-z0-9_-]{1,25}$/).test(name) ||
    ['directory', 'videos', 'search', 'settings', 'login', 'browse', 'categories'].includes(name)
  )
    throw new UserError(
      'Informe o nome ou link direto do canal, sem páginas de vídeos ou configurações.',
    );
  return {
    plataforma: platform,
    identificador: name,
    url: `https://${platform === 'twitch' ? 'www.twitch.tv' : 'kick.com'}/${name}`,
  };
}

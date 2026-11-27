import { decorateEmbed } from './message-templates.js';
/**
 * Fontes de promoções Steam/Epic, pesquisa Steam e publicação de novidades.
 * Lojas, gratuitos, desconto, intervalo e limite ficam no painel; preserve a deduplicação.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { notifyPromotionBatch } from './promotion-notifications.js';
import { embed, money, cut } from './utils.js';
import { markPosted, unposted } from './store.js';
import { isCommandEnabled } from './command-visibility.js';
import { promotionLimit } from './promotion-settings.js';
import { EPIC_PROMOTIONS_URL, normalizeEpicPromotions } from './epic.js';

export async function fetchJson(url) {
  const response = await fetch(url, {
    headers: { 'User-Agent': 'TavernaDoNorteBot/1.0' },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`Fonte indisponível (${response.status}).`);
  return response.json();
}

export function normalizeSpecials(data, minimum = 20, now = Date.now()) {
  return (data.specials?.items ?? [])
    .filter(
      (x) =>
        x.discount_percent >= minimum &&
        x.discount_percent > 0 &&
        Number.isFinite(x.final_price) &&
        (!x.discount_expiration || x.discount_expiration * 1000 > now),
    )
    .map((x) => {
      const kind = x.type === 1 ? 'sub' : x.type === 2 ? 'bundle' : 'app';
      return {
        key: `steam:${kind}:${x.id}:${x.final_price}:${x.discount_percent}`,
        title: x.name,
        url: `https://store.steampowered.com/${kind}/${x.id}/`,
        price:
          x.final_price === 0
            ? 'GRÁTIS durante a promoção'
            : money(x.final_price, x.currency || 'BRL'),
        discount: x.discount_percent,
        original: money(x.original_price, x.currency || 'BRL'),
        image: x.header_image || x.large_capsule_image,
        end: x.discount_expiration ? `<t:${x.discount_expiration}:f>` : 'Confira o prazo na loja.',
        source: 'Steam',
        free: x.final_price === 0,
      };
    });
}

export function normalizeGiveaways(data, now = Date.now()) {
  if (!Array.isArray(data)) return [];
  return data
    .filter(
      (x) =>
        x.status === 'Active' &&
        x.type === 'Game' &&
        /steam/i.test(x.platforms) &&
        (x.end_date !== 'N/A'
          ? Date.parse(x.end_date.replace(' ', 'T') + 'Z') > now
          : Date.parse(x.published_date.replace(' ', 'T') + 'Z') > now - 30 * 86400000),
    )
    .map((x) => ({
      key: `gamerpower:${x.id}`,
      title: x.title,
      url: x.gamerpower_url,
      price: 'Resgate gratuito • pode exigir conta, pontos ou outras condições',
      discount: 100,
      image: x.image,
      end: x.end_date === 'N/A' ? 'Prazo não informado; sujeito a estoque de chaves.' : x.end_date,
      source: 'GamerPower',
      free: true,
    }))
    .filter((x) => {
      try {
        return new URL(x.url).hostname === 'www.gamerpower.com';
      } catch {
        return false;
      }
    });
}

export async function offers(config = {}, onError = () => {}, loadJson = fetchJson) {
  const sources = [];
  if (config.steam !== false) {
    sources.push({
      name: 'Steam',
      url: 'https://store.steampowered.com/api/featuredcategories?cc=br&l=brazilian',
      normalize: (data) => normalizeSpecials(data, config.descontoMinimo),
    });
    if (config.gratuitos)
      sources.push({
        name: 'GamerPower',
        url: 'https://www.gamerpower.com/api/giveaways?platform=steam&type=game&sort-by=date',
        normalize: normalizeGiveaways,
      });
  }
  if (config.epic !== false)
    sources.push({
      name: 'Epic Games',
      url: EPIC_PROMOTIONS_URL,
      normalize: (data) => normalizeEpicPromotions(data, config.descontoMinimo),
    });
  if (!sources.length) return [];
  const results = await Promise.allSettled(
    sources.map(async (source) => source.normalize(await loadJson(source.url))),
  );
  for (const [index, result] of results.entries())
    if (result.status === 'rejected')
      onError(new Error(`Não foi possível consultar a fonte ${sources[index].name}.`));
  if (results.every((x) => x.status === 'rejected'))
    throw new Error('As fontes de promoções estão temporariamente indisponíveis.');
  return results
    .flatMap((result) => (result.status === 'fulfilled' ? result.value : []))
    .filter((x) => config.gratuitos || !x.free)
    .sort((a, b) => Number(b.free) - Number(a.free) || b.discount - a.discount);
}

export function offerEmbed(item) {
  const link =
    item.source === 'Epic Games'
      ? 'Abrir a Epic Games Store'
      : item.source === 'Steam'
        ? 'Abrir a loja Steam'
        : 'Consultar o resgate e suas condições';
  const result = embed(
    `🏷️ ${cut(item.title, 240)}`,
    `**Loja:** ${item.source === 'GamerPower' ? 'Steam • resgate por site externo' : item.source}\n**${item.free ? 'Resgate' : 'Preço atual'}:** ${item.price}\n${item.original ? `**Preço anterior:** ${item.original}\n**Desconto:** ${item.discount}%\n` : ''}**Validade da oferta:** ${item.end}\n\n[${link}](${item.url})\n\nPreços e disponibilidade podem mudar. Confira a região, o prazo e as condições na página da oferta.`,
    false,
  ).setURL(item.url);
  if (item.image?.startsWith('https://')) result.setImage(item.image);
  if (item.source === 'GamerPower')
    result.setFooter({ text: 'Fonte: GamerPower.com • ofertas externas para Steam' });
  return decorateEmbed(result, 'promocoes', { jogo: item.title });
}

export async function searchGame(term) {
  const data = await fetchJson(
    `https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(term)}&l=brazilian&cc=br`,
  );
  return (data.items ?? []).filter((x) => x.type === 'app').slice(0, 5);
}

export async function gameDetails(appid) {
  if (!/^\d{1,10}$/.test(String(appid))) throw new Error('Use o número do aplicativo Steam.');
  const json = await fetchJson(
    `https://store.steampowered.com/api/appdetails?appids=${appid}&cc=br&l=brazilian`,
  );
  if (!json[appid]?.success) throw new Error('Jogo não encontrado na Steam para a região Brasil.');
  return json[appid].data;
}

export function createPromotionService(
  client,
  configStore,
  state,
  log = console.error,
  loadOffers = offers,
  { publications } = {},
) {
  let runningPoll = null;
  let timer,
    busy = false,
    stopped = true;
  async function pollOnce(manual = false) {
    if (busy) return { enviados: 0, ocupado: true };
    const cfg = configStore.data;
    if (!isCommandEnabled(cfg, 'promocoes')) return { enviados: 0, desativado: true };
    if (!manual && !cfg.promocoes.ativo) return { enviados: 0 };
    busy = true;
    try {
      const channel = await client.channels.fetch(cfg.canais.promocoes);
      if (!channel?.isTextBased() || channel.guildId !== cfg.guildId)
        throw new Error('Configure um canal de promoções válido.');
      let fontesIndisponiveis = 0;
      const items = await loadOffers(cfg.promocoes, (error) => {
        fontesIndisponiveis++;
        log(error);
      });
      // Marcadores de ofertas ainda em uso permanecem recentes para não repetir uma promoção longa.
      for (const item of items)
        if (state.data.ofertasEnviadas?.[item.key])
          state.data.ofertasEnviadas[item.key] = Date.now();
      const fresh = unposted(items, state.data.ofertasEnviadas ?? {});
      let enviados = 0;
      const published = [];
      for (const item of fresh.slice(0, promotionLimit(cfg.promocoes))) {
        if (!isCommandEnabled(configStore.data, 'promocoes')) return { enviados, desativado: true };
        const payload = { embeds: [offerEmbed(item)], allowedMentions: { parse: [] } };
        if (publications) {
          if (!(await publications.publishPromotion(channel, item, payload))) continue;
        } else await channel.send(payload);
        published.push(item);
        markPosted(state, item.key);
        enviados++;
      }
      try {
        await notifyPromotionBatch(channel, published, cfg, state);
      } catch {
        log(
          new Error(
            'Não foi possível mencionar os cargos de promoções; ofertas foram preservadas.',
          ),
        );
      }
      // Um jogo seguido só dispara quando entra em promoção ou fica mais barato.
      for (const [id, previous] of Object.entries(state.data.seguidos ?? {}).slice(0, 25)) {
        if (
          !isCommandEnabled(configStore.data, 'promocoes') ||
          !isCommandEnabled(configStore.data, 'seguir')
        )
          break;
        try {
          const game = await gameDetails(id);
          const price = game.price_overview;
          if (price?.discount_percent > 0 && price.final < previous.preco) {
            const item = {
              key: `seguido:${id}:${price.final}`,
              title: game.name,
              url: `https://store.steampowered.com/app/${id}/`,
              price: money(price.final, price.currency),
              original: money(price.initial, price.currency),
              discount: price.discount_percent,
              image: game.header_image,
              end:
                items.find((offer) => offer.url === `https://store.steampowered.com/app/${id}/`)
                  ?.end ?? 'Confira o prazo na loja.',
              source: 'Steam',
            };
            if (
              isCommandEnabled(configStore.data, 'promocoes') &&
              isCommandEnabled(configStore.data, 'seguir') &&
              unposted([item], state.data.ofertasEnviadas ?? {}).length
            ) {
              const payload = { embeds: [offerEmbed(item)], allowedMentions: { parse: [] } };
              if (publications) {
                if (!(await publications.publishPromotion(channel, item, payload))) continue;
              } else await channel.send(payload);
              markPosted(state, item.key);
              enviados++;
            }
          }
          previous.preco = price?.final ?? previous.preco;
          previous.nome = game.name;
        } catch (error) {
          log(error);
        }
      }
      state.data.ultimaVerificacao = new Date().toISOString();
      state.save();
      return { enviados, encontradas: items.length, fontesIndisponiveis };
    } finally {
      busy = false;
    }
  }
  function poll(manual = false) {
    if (busy) return Promise.resolve({ enviados: 0, ocupado: true });
    const task = pollOnce(manual);
    runningPoll = task;
    task
      .finally(() => {
        if (runningPoll === task) runningPoll = null;
      })
      .catch(() => {});
    return task;
  }
  async function tick() {
    try {
      await poll();
    } catch (error) {
      log(error);
    }
    if (!stopped)
      timer = setTimeout(tick, Math.max(5, configStore.data.promocoes.intervaloMinutos) * 60000);
  }
  return {
    get busy() {
      return busy;
    },
    poll,
    start() {
      if (!stopped || !isCommandEnabled(configStore.data, 'promocoes')) return;
      stopped = false;
      timer = setTimeout(tick, 10000);
    },
    stop() {
      stopped = true;
      clearTimeout(timer);
      return runningPoll ?? Promise.resolve();
    },
  };
}

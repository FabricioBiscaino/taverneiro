/**
 * Normalização das promoções selecionadas da Epic Games no Brasil.
 * Escolha a loja no painel; preserve preço, moeda e janela ativa antes de anunciar gratuidade.
 * Consulte MANUTENCAO.md para localizar configurações e pontos de segurança.
 */
import { money } from './utils.js';

// Catálogo público de promoções selecionadas da Epic, localizado para o Brasil.
// Não representa todas as ofertas da loja e não exige conta ou credencial Epic.
export const EPIC_PROMOTIONS_URL =
  'https://store-site-backend-static.ak.epicgames.com/freeGamesPromotions?locale=pt-BR&country=BR&allowCountries=BR';

function productUrl(item) {
  const mappings = [...(item.offerMappings ?? []), ...(item.catalogNs?.mappings ?? [])];
  const slug = (
    mappings.find((x) => x.pageType === 'productHome')?.pageSlug ||
    mappings[0]?.pageSlug ||
    item.productSlug ||
    ''
  ).replace(/\/home$/, '');
  if (!/^[a-z0-9][a-z0-9-]*(?:\/[a-z0-9][a-z0-9-]*)*$/i.test(slug)) return null;
  return `https://store.epicgames.com/pt-BR/p/${slug}`;
}

export function normalizeEpicPromotions(data, minimum = 20, now = Date.now()) {
  const elements = data?.data?.Catalog?.searchStore?.elements;
  if (!Array.isArray(elements) || data.errors?.length)
    throw new Error('A Epic Games retornou um catálogo de promoções inválido.');
  const result = new Map();
  for (const item of elements) {
    if (
      !item ||
      item.offerType !== 'BASE_GAME' ||
      (item.status && item.status !== 'ACTIVE') ||
      item.isCodeRedemptionOnly
    )
      continue;
    if (item.effectiveDate && !(Date.parse(item.effectiveDate) <= now)) continue;
    if (item.expiryDate && !(Date.parse(item.expiryDate) > now)) continue;
    const price = item.price?.totalPrice,
      original = price?.originalPrice,
      final = price?.discountPrice;
    if (
      price?.currencyCode !== 'BRL' ||
      !Number.isSafeInteger(original) ||
      original <= 0 ||
      !Number.isSafeInteger(final) ||
      final < 0 ||
      final >= original
    )
      continue;
    const windows = (item.promotions?.promotionalOffers ?? []).flatMap(
      (group) => group.promotionalOffers ?? [],
    );
    const active = windows.filter(
      (p) => Date.parse(p.startDate) <= now && Date.parse(p.endDate) > now,
    );
    const free = final === 0;
    // Preço zero isolado não comprova um resgate: exige janela gratuita em vigor.
    const promotion = free
      ? active.find((p) => p.discountSetting?.discountPercentage === 0)
      : active[0];
    if ((free && !promotion) || (!free && item.promotions && !promotion)) continue;
    const discount = Math.round(((original - final) * 100) / original);
    if (!free && discount < minimum) continue;
    const url = productUrl(item);
    if (
      !url ||
      typeof item.id !== 'string' ||
      !item.id ||
      typeof item.namespace !== 'string' ||
      !item.namespace ||
      !item.title
    )
      continue;
    const end = promotion
      ? Date.parse(promotion.endDate)
      : item.expiryDate
        ? Date.parse(item.expiryDate)
        : null;
    const image = ['OfferImageWide', 'DieselStoreFrontWide', 'Thumbnail']
      .map((type) => item.keyImages?.find((x) => x.type === type)?.url)
      .find(Boolean);
    const identity = `${item.namespace}:${item.id}`;
    result.set(identity, {
      key: `epic:${identity}:${final}:${promotion?.startDate ?? ''}:${promotion?.endDate ?? ''}`,
      title: item.title,
      url,
      price: free ? 'GRÁTIS para resgatar na Epic Games' : money(final, 'BRL'),
      original: money(original, 'BRL'),
      discount,
      free,
      source: 'Epic Games',
      end: end ? `<t:${Math.floor(end / 1000)}:f>` : 'Confira o prazo na loja.',
      image: image?.startsWith('https://') ? image : undefined,
    });
  }
  return [...result.values()];
}

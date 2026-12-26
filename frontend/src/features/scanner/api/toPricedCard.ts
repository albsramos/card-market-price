import { LANGUAGES, toCardId, type Language } from '../domain/language';
import type { Price, PricedCard } from '../domain/price';

type TcgplayerPrinting = { productId?: number; lowPrice?: number | null; marketPrice?: number | null; highPrice?: number | null };

export type CardDto = {
  id: string;
  name: string;
  localId: string;
  image?: string;
  set: { name: string; cardCount?: { official?: number } };
  pricing?: {
    cardmarket?: ({ updated?: string } & Record<string, unknown>) | null;
    tcgplayer?: ({ updated?: string; unit?: string } & Record<string, unknown>) | null;
  } | null;
};

const PRINTINGS: Record<string, string> = {
  normal: 'Normal',
  holofoil: 'Holo',
  unlimited: 'Unlimited',
  'unlimited-holofoil': 'Unlimited holo',
  'reverse-holofoil': 'Reverse holo',
};

export function toPricedCard(dto: CardDto, language: Language): PricedCard {
  const official = dto.set.cardCount?.official;
  return {
    id: toCardId(language, dto.id),
    language,
    name: dto.name,
    number: official ? `${dto.localId}/${official}` : dto.localId,
    setName: dto.set.name,
    imageUrl: dto.image ? `${dto.image}/low.webp` : null,
    isHolo: isHolo(dto),
    prices: { USD: fromTcgplayer(dto), EUR: fromCardmarket(dto) },
    updatedAt: {
      USD: dto.pricing?.tcgplayer?.updated ?? null,
      EUR: dto.pricing?.cardmarket?.updated ?? null,
    },
    shopUrls: { USD: tcgplayerUrl(dto), EUR: cardmarketUrl(dto, language) },
  };
}

/** Straight to the product when its id is known, otherwise a search for it. */
function tcgplayerUrl(dto: CardDto): string {
  const productId = tcgplayerPrintings(dto).find(([, printing]) => printing.productId)?.[1].productId;
  if (productId) return `https://www.tcgplayer.com/product/${productId}`;
  return `https://www.tcgplayer.com/search/pokemon/product?q=${encodeURIComponent(searchText(dto))}`;
}

/** Cardmarket sells every language on one page, so the link filters its offers. */
function cardmarketUrl(dto: CardDto, language: Language): string {
  const hasFirstEdition = tcgplayerPrintings(dto).some(([key]) => isFirstEdition(key));
  const filter = `&language=${LANGUAGES[language].cardmarketId}${hasFirstEdition ? '&isFirstEd=N' : ''}`;
  const productId = dto.pricing?.cardmarket?.['idProduct'];
  if (typeof productId === 'number') return `https://www.cardmarket.com/en/Pokemon/Products?idProduct=${productId}${filter}`;
  return `https://www.cardmarket.com/en/Pokemon/Products/Search?searchString=${encodeURIComponent(dto.name)}${filter}`;
}

/** 1st Edition copies sell for several times more, and the app only prices the common Unlimited ones. */
const isFirstEdition = (printing: string) => printing.startsWith('1st-edition');

/** Foil is a separate card in old sets and a separate printing in new ones, so any plain printing rules it out. */
function isHolo(dto: CardDto): boolean {
  const regular = tcgplayerPrintings(dto).filter(([key]) => !key.startsWith('reverse'));
  return regular.length > 0 && regular.every(([key]) => key.endsWith('holofoil'));
}

const searchText = (dto: CardDto) => `${dto.name} ${dto.localId} ${dto.set.name}`;

function tcgplayerPrintings(dto: CardDto): [string, TcgplayerPrinting][] {
  return Object.entries(dto.pricing?.tcgplayer ?? {}).filter(
    (entry): entry is [string, TcgplayerPrinting] => typeof entry[1] === 'object' && entry[1] !== null,
  );
}

function fromTcgplayer(dto: CardDto): Price[] {
  const order = Object.keys(PRINTINGS);
  return tcgplayerPrintings(dto)
    .filter(([key]) => !isFirstEdition(key))
    .sort(([a], [b]) => rank(order, a) - rank(order, b))
    .map(([key, value]) => ({
      printing: PRINTINGS[key] ?? key.replaceAll('-', ' '),
      low: positive(value.lowPrice),
      market: positive(value.marketPrice),
      high: positive(value.highPrice),
    }));
}

/** Cardmarket gives one regular and one foil price per card, and no highest listing. */
function fromCardmarket(dto: CardDto): Price[] {
  const guide = dto.pricing?.cardmarket;
  if (!guide) return [];
  const rows = [
    { printing: 'Standard', low: positive(guide['low']), market: positive(guide['trend']), high: null },
    { printing: 'Holo / reverse', low: positive(guide['low-holo']), market: positive(guide['trend-holo']), high: null },
  ];
  return rows.filter((row) => row.low !== null || row.market !== null);
}

/** The feed uses 0 for "no data". */
function positive(value: unknown): number | null {
  return typeof value === 'number' && value > 0 ? value : null;
}

function rank(order: string[], key: string): number {
  const index = order.indexOf(key);
  return index === -1 ? order.length : index;
}

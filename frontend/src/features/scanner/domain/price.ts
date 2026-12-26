import type { Language } from './language';

export type Currency = 'USD' | 'EUR';

/** Listing range and going rate for one printing. None of these are per-condition prices. */
export type Price = { printing: string; low: number | null; market: number | null; high: number | null };

export type PricedCard = {
  /** The index id, see `parseCardId`. */
  id: string;
  language: Language;
  name: string;
  number: string;
  setName: string;
  imageUrl: string | null;
  /** The regular printing is foil. False for a card that only has a reverse holo version, or when nobody says. */
  isHolo: boolean;
  prices: Record<Currency, Price[]>;
  updatedAt: Record<Currency, string | null>;
  /** The card's page at TCGplayer (USD) and Cardmarket (EUR). */
  shopUrls: Record<Currency, string>;
};

/** The chosen currency, or the other one when only that shop has a price (most Japanese and Chinese cards). */
export function pricedCurrency(card: PricedCard, preferred: Currency): Currency {
  const other = preferred === 'USD' ? 'EUR' : 'USD';
  return headlinePrice(card, preferred) === null && headlinePrice(card, other) !== null ? other : preferred;
}

/** The figure on the camera label: the plainest printing with a going rate. */
export function headlinePrice(card: PricedCard, currency: Currency): number | null {
  return headline(card, currency)?.market ?? null;
}

/** Which printing the figure is for, such as Unlimited rather than 1st Edition. */
export function headlinePrinting(card: PricedCard, currency: Currency): string | null {
  return headline(card, currency)?.printing ?? null;
}

function headline(card: PricedCard, currency: Currency): Price | undefined {
  return card.prices[currency].find((price) => price.market !== null);
}

/** True when printings of the same picture (normal, reverse holo) differ enough that the label may mislead. */
export function isPrintingSensitive(card: PricedCard, currency: Currency): boolean {
  const markets = card.prices[currency].flatMap((price) => price.market ?? []);
  return markets.length > 1 && Math.max(...markets) > 1.5 * Math.min(...markets);
}

export function formatPrice(amount: number | null, currency: Currency): string {
  if (amount === null) return '–';
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(amount);
}

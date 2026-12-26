export type Currency = 'USD' | 'EUR';

/** Listing range and going rate for one printing. None of these are per-condition prices. */
export type Price = { printing: string; low: number | null; market: number | null; high: number | null };

export type PricedCard = {
  id: string;
  name: string;
  number: string;
  setName: string;
  imageUrl: string | null;
  prices: Record<Currency, Price[]>;
  updatedAt: Record<Currency, string | null>;
  /** The card's page at TCGplayer (USD) and Cardmarket (EUR). */
  shopUrls: Record<Currency, string>;
};

/** The figure on the camera label: the plainest printing with a going rate. */
export function headlinePrice(card: PricedCard, currency: Currency): number | null {
  return card.prices[currency].find((price) => price.market !== null)?.market ?? null;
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

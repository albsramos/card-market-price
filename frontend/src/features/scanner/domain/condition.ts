import { headlinePrice, type Currency, type PricedCard } from './price';

export type Condition = 'Near mint' | 'Lightly played' | 'Moderately played' | 'Heavily played' | 'Damaged';

/**
 * Rough share of the near mint price each condition sells for. These are assumptions, not market data: the price
 * source has no per-condition prices. Real gaps vary by card and are widest for old, expensive ones. Replace this
 * table when a per-condition source is connected, and always label the results as estimates until then.
 */
const SHARE_OF_NEAR_MINT: Record<Condition, number> = {
  'Near mint': 1,
  'Lightly played': 0.85,
  'Moderately played': 0.7,
  'Heavily played': 0.5,
  Damaged: 0.35,
};

export type ConditionPrice = { condition: Condition; amount: number };
export type ConditionRange = { damaged: number; nearMint: number };

/** Best condition first. Empty when the card has no going rate. */
export function estimateByCondition(card: PricedCard, currency: Currency): ConditionPrice[] {
  const nearMint = headlinePrice(card, currency);
  if (nearMint === null) return [];
  return Object.entries(SHARE_OF_NEAR_MINT).map(([condition, share]) => ({
    condition: condition as Condition,
    amount: nearMint * share,
  }));
}

export function estimateRange(card: PricedCard, currency: Currency): ConditionRange | null {
  const nearMint = headlinePrice(card, currency);
  return nearMint === null ? null : { damaged: nearMint * SHARE_OF_NEAR_MINT.Damaged, nearMint };
}

/** Range for a whole scan. Cards without a price are left out and counted. */
export function totalRange(cards: { card: PricedCard; copies: number }[], currency: Currency) {
  const total = { damaged: 0, nearMint: 0, unpricedCount: 0 };
  for (const { card, copies } of cards) {
    const range = estimateRange(card, currency);
    if (!range) {
      total.unpricedCount += copies;
      continue;
    }
    total.damaged += range.damaged * copies;
    total.nearMint += range.nearMint * copies;
  }
  return total;
}

import { headlinePrice, pricedCurrency, type Currency, type PricedCard } from './price';
import type { Finding } from './scanLog';

/**
 * Cards that need the user's choice first, then the most valuable, by the price shown for one copy. Cards without a
 * price, or still loading, go last. Equal ones keep the order they were found in.
 */
export function sortFindings<Row extends { finding: Finding; card: PricedCard | undefined }>(
  rows: Row[],
  preferred: Currency,
): Row[] {
  const rank = ({ finding, card }: Row) => {
    if (finding.kind !== 'identified') return Infinity;
    return card ? (headlinePrice(card, pricedCurrency(card, preferred)) ?? -1) : -1;
  };
  // Not a subtraction: Infinity minus Infinity isn't a number.
  return rows.toSorted((a, b) => (rank(a) === rank(b) ? 0 : rank(a) > rank(b) ? -1 : 1));
}

import { describe, expect, it } from 'vitest';
import { estimateByCondition, totalRange } from './condition';
import type { PricedCard } from './price';

const priced = (market: number | null): PricedCard => ({
  id: 'x', language: 'en', name: 'X', number: '1', setName: 'S', imageUrl: null, isHolo: false,
  prices: { USD: [{ printing: 'Normal', low: null, market, high: null }], EUR: [] },
  updatedAt: { USD: null, EUR: null },
  shopUrls: { USD: '', EUR: '' },
});

describe('condition estimates', () => {
  it('fall from near mint to damaged', () => {
    const amounts = estimateByCondition(priced(100), 'USD').map((price) => price.amount);
    expect(amounts[0]).toBe(100);
    expect(amounts).toEqual(amounts.toSorted((a, b) => b - a));
    expect(estimateByCondition(priced(null), 'USD')).toEqual([]);
  });

  it('add up copies and report cards without a price', () => {
    const total = totalRange([{ card: priced(10), copies: 2 }, { card: priced(null), copies: 1 }], 'USD');
    expect(total).toEqual({ damaged: 7, nearMint: 20, unpricedCount: 1 });
  });
});

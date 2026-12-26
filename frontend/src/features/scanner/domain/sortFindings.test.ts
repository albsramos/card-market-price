import { expect, it } from 'vitest';
import type { PricedCard } from './price';
import type { Finding } from './scanLog';
import { sortFindings } from './sortFindings';

const row = (key: string, usd: number | null, eur: number | null, kind: Finding['kind'] = 'identified') => {
  const price = (market: number | null) => [{ printing: 'Normal', low: null, market, high: null }];
  const card: PricedCard = {
    id: key, language: 'en', name: key, number: '1', setName: 'Set', imageUrl: null, isHolo: false,
    prices: { USD: price(usd), EUR: price(eur) },
    updatedAt: { USD: null, EUR: null },
    shopUrls: { USD: '', EUR: '' },
  };
  return { finding: { key, cardIds: [key], kind, copies: 1 }, card };
};

it('puts open choices first, then the most valuable in the chosen currency, and unpriced cards last', () => {
  const loading = { finding: row('loading', 0, 0).finding, card: undefined };
  const rows = [
    row('cheap', 1, 9), row('unpriced', null, null), row('dear', 50, 5), loading,
    row('euro only', null, 7), row('open', 2, 2, 'ambiguous'), row('open too', 90, 90, 'suggested'),
  ];
  const keys = (currency: 'USD' | 'EUR') => sortFindings(rows, currency).map(({ finding }) => finding.key);
  expect(keys('USD')).toEqual(['open', 'open too', 'dear', 'euro only', 'cheap', 'unpriced', 'loading']);
  expect(keys('EUR')).toEqual(['open', 'open too', 'cheap', 'euro only', 'dear', 'unpriced', 'loading']);
});

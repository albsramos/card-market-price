import { describe, expect, it } from 'vitest';
import { headlinePrice, isPrintingSensitive } from '../domain/price';
import { toPricedCard, type CardDto } from './toPricedCard';

// Trimmed from the live API, 2026-12-25.
const mewtwo: CardDto = {
  id: 'xy12-51',
  name: 'Mewtwo',
  localId: '51',
  image: 'https://assets.tcgdex.net/en/xy/xy12/51',
  set: { name: 'Evolutions', cardCount: { official: 108 } },
  pricing: {
    cardmarket: { updated: '2026-12-25T14:33:53.604Z', unit: 'EUR', idProduct: 293405, low: 0.2, trend: 4.35, 'low-holo': 2, 'trend-holo': 9.01 },
    tcgplayer: {
      unit: 'USD',
      updated: '2026-12-25T14:34:03.049Z',
      'reverse-holofoil': { lowPrice: 9.27, highPrice: 107.39, marketPrice: 16.58 },
      normal: { productId: 124064, lowPrice: 1.2, highPrice: 96.95, marketPrice: 4.06 },
    },
  },
};

describe('toPricedCard', () => {
  it('puts the plain printing first and uses it for the label', () => {
    const card = toPricedCard(mewtwo);
    expect(card.number).toBe('51/108');
    expect(card.prices.USD.map((p) => p.printing)).toEqual(['Normal', 'Reverse holo']);
    expect(headlinePrice(card, 'USD')).toBe(4.06);
    expect(headlinePrice(card, 'EUR')).toBe(4.35);
    expect(isPrintingSensitive(card, 'USD')).toBe(true);
  });

  it('links to the product pages, or to a search when there is no product id', () => {
    expect(toPricedCard(mewtwo).shopUrls).toEqual({
      USD: 'https://www.tcgplayer.com/product/124064',
      EUR: 'https://www.cardmarket.com/en/Pokemon/Products?idProduct=293405',
    });
    expect(toPricedCard({ ...mewtwo, pricing: null }).shopUrls.EUR).toContain('Search?searchString=Mewtwo');
  });

  it('treats zero as missing', () => {
    const card = toPricedCard({ ...mewtwo, pricing: { cardmarket: { low: 250, trend: 2005.01, 'trend-holo': 0 } } });
    expect(card.prices.EUR).toEqual([{ printing: 'Standard', low: 250, market: 2005.01, high: null }]);
    expect(card.prices.USD).toEqual([]);
    expect(headlinePrice(card, 'USD')).toBeNull();
  });
});

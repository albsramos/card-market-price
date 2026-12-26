import { describe, expect, it } from 'vitest';
import { headlinePrice, headlinePrinting, isPrintingSensitive } from '../domain/price';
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
  it('keeps the language in the id of a Japanese card, so choosing it never loads the English one', () => {
    expect(toPricedCard(mewtwo, 'ja').id).toBe(`ja/${mewtwo.id}`);
    expect(toPricedCard(mewtwo, 'pt').id).toBe(`pt/${mewtwo.id}`);
  });

  it('puts the plain printing first and uses it for the label', () => {
    const card = toPricedCard(mewtwo, 'en');
    expect(card.number).toBe('51/108');
    expect(card.prices.USD.map((p) => p.printing)).toEqual(['Normal', 'Reverse holo']);
    expect(headlinePrice(card, 'USD')).toBe(4.06);
    expect(headlinePrice(card, 'EUR')).toBe(4.35);
    expect(isPrintingSensitive(card, 'USD')).toBe(true);
  });

  it('links to the product pages, or to a search when there is no product id', () => {
    expect(toPricedCard(mewtwo, 'en').shopUrls).toEqual({
      USD: 'https://www.tcgplayer.com/product/124064',
      EUR: 'https://www.cardmarket.com/en/Pokemon/Products?idProduct=293405&language=1',
    });
    expect(toPricedCard({ ...mewtwo, pricing: null }, 'pt').shopUrls.EUR).toContain('Search?searchString=Mewtwo&language=8');
  });

  it('calls a card holo only when its regular printing is foil', () => {
    const isHolo = (...printings: string[]) =>
      toPricedCard({ ...mewtwo, pricing: { tcgplayer: Object.fromEntries(printings.map((key) => [key, {}])) } }, 'en').isHolo;
    // Jungle Vileplume 15 and 31, Delcatty, a card with a normal and a reverse version, one nobody prices.
    expect(isHolo('1st-edition-holofoil', 'unlimited-holofoil')).toBe(true);
    expect(isHolo('1st-edition', 'unlimited')).toBe(false);
    expect(isHolo('holofoil', 'reverse-holofoil')).toBe(true);
    expect(isHolo('normal', 'reverse-holofoil')).toBe(false);
    expect(isHolo()).toBe(false);
  });

  it('treats zero as missing', () => {
    const card = toPricedCard({ ...mewtwo, pricing: { cardmarket: { low: 250, trend: 2005.01, 'trend-holo': 0 } } }, 'en');
    expect(card.prices.EUR).toEqual([{ printing: 'Standard', low: 250, market: 2005.01, high: null }]);
    expect(card.prices.USD).toEqual([]);
    expect(headlinePrice(card, 'USD')).toBeNull();
  });

  it('leaves 1st Edition out of the prices and the Cardmarket link', () => {
    const tcgplayer = { '1st-edition-holofoil': { marketPrice: 149 }, 'unlimited-holofoil': { marketPrice: 33 } };
    const card = toPricedCard({ ...mewtwo, pricing: { tcgplayer } }, 'pt');
    expect(headlinePrice(card, 'USD')).toBe(33);
    expect(headlinePrinting(card, 'USD')).toBe('Unlimited holo');
    expect(card.prices.USD).toHaveLength(1);
    expect(card.shopUrls.EUR).toContain('&isFirstEd=N');
  });
});

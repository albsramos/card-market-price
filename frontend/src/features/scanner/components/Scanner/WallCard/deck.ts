import { CARD_PICTURES } from './cardPictures';

/** Shuffled once per visit. Drawing in order means no card shows twice until the whole deck has been seen. */
const deck = CARD_PICTURES.map((path) => ({ path, order: Math.random() })).sort((a, b) => a.order - b.order);
let next = 0;

export function drawCard(): string {
  const { path } = deck[next]!;
  next = (next + 1) % deck.length;
  return `https://assets.tcgdex.net/en/${path}/low.webp`;
}

import { isSnapshotBuild } from '@/shared/lib/snapshotBuild';
import { CARD_PICTURES } from './cardPictures';

const SNAPSHOT_PICTURES = 40;

const pictures = isSnapshotBuild
  ? Array.from({ length: SNAPSHOT_PICTURES }, (_, number) => `wall/${number}.webp`)
  : CARD_PICTURES.map((path) => `https://assets.tcgdex.net/en/${path}/low.webp`);

/** Shuffled once per visit. Drawing in order means no card shows twice until the whole deck has been seen. */
const deck = pictures.map((url) => ({ url, order: Math.random() })).sort((a, b) => a.order - b.order);
let next = 0;

export function drawCard(): string {
  const { url } = deck[next]!;
  next = (next + 1) % deck.length;
  return url;
}

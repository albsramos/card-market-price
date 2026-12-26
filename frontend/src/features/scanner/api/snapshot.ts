import type { CardDto } from './toPricedCard';

/** `picture` is the card's place on its sheet, counted row by row. */
type Entry = { card: CardDto; picture: number };
type Shard = { entries: Record<string, Entry>; sheet: Blob };

const SHARDS = 26;
const PICTURE = { width: 90, height: 124, perRow: 32 };
const shards = new Map<number, Promise<Shard>>();

/** Reads one card from the files that tools/build_snapshot.py wrote. The picture comes back as a data URL. */
export async function readSnapshot(cardId: string): Promise<{ card: CardDto; pictureUrl: string }> {
  const number = shardOf(cardId);
  if (!shards.has(number)) shards.set(number, load(number));
  try {
    const { entries, sheet } = await shards.get(number)!;
    const entry = entries[cardId];
    if (!entry) throw new Error(`No price saved for ${cardId}`);
    return { card: entry.card, pictureUrl: await cutOut(sheet, entry.picture) };
  } catch (error) {
    shards.delete(number);
    throw error;
  }
}

/** Must match `shard_of` in tools/build_snapshot.py. */
export function shardOf(cardId: string): number {
  let total = 0;
  for (const letter of cardId) total = (total * 31 + letter.codePointAt(0)!) % 65521;
  return total % SHARDS;
}

async function load(number: number): Promise<Shard> {
  const [entries, sheet] = await Promise.all([
    fetchOk(`prices/${number}.json`).then((response) => response.json() as Promise<Shard['entries']>),
    fetchOk(`pictures/${number}.webp`).then((response) => response.blob()),
  ]);
  return { entries, sheet };
}

async function fetchOk(path: string): Promise<Response> {
  const response = await fetch(new URL(path, document.baseURI));
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response;
}

async function cutOut(sheet: Blob, place: number): Promise<string> {
  const { width, height, perRow } = PICTURE;
  const left = (place % perRow) * width;
  const top = Math.floor(place / perRow) * height;
  const picture = await createImageBitmap(sheet, left, top, width, height);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  canvas.getContext('2d')!.drawImage(picture, 0, 0);
  picture.close();
  return canvas.toDataURL('image/jpeg', 0.85);
}

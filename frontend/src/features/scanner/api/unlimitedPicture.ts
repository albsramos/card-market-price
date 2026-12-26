import { cutOut, fetchOk } from './pictureSheet';

/** Sets the picture source only has 1st Edition scans of. Must match STAMPED_SETS in tools/first_edition.py. */
const STAMPED_SETS = /^(base[1235]|gym[12]|neo[1234])-/;

let loading: Promise<{ cardIds: string[]; sheet: Blob }> | null = null;

/** The card without the 1st Edition stamp. Null for cards whose usual picture has none. */
export async function unlimitedPicture(id: string): Promise<string | null> {
  if (!STAMPED_SETS.test(id)) return null;
  loading ??= load();
  try {
    const { cardIds, sheet } = await loading;
    const place = cardIds.indexOf(id);
    return place === -1 ? null : await cutOut(sheet, place);
  } catch (error) {
    // The price matters more than the picture.
    console.error(error);
    loading = null;
    return null;
  }
}

async function load() {
  const [cardIds, sheet] = await Promise.all([
    fetchOk('unlimited/cards.json').then((response) => response.json() as Promise<string[]>),
    fetchOk('unlimited/sheet.webp').then((response) => response.blob()),
  ]);
  return { cardIds, sheet };
}

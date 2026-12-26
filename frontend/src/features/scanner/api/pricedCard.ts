import { useQueries } from '@tanstack/react-query';
import { getJson, HttpError } from '@/shared/http';
import { isSnapshotBuild } from '@/shared/lib/snapshotBuild';
import { parseCardId, toCardId, type Language } from '../domain/language';
import type { PricedCard } from '../domain/price';
import { readSnapshot } from './snapshot';
import { toPricedCard, type CardDto } from './toPricedCard';
import { unlimitedPicture } from './unlimitedPicture';

const API = 'https://api.tcgdex.net/v2';

async function fetchPricedCard(language: Language, id: string, signal: AbortSignal): Promise<PricedCard> {
  if (isSnapshotBuild) {
    // English and Portuguese share one entry.
    const { card, pictureUrl } = await readSnapshot(language === 'pt' ? id : toCardId(language, id));
    return { ...toPricedCard(card, language), imageUrl: pictureUrl };
  }
  const fetchIn = async (source: Language) => {
    const [dto, cleanUrl] = await Promise.all([
      getJson<CardDto>(`${API}/${source}/cards/${encodeURI(id)}`, signal),
      source === 'en' || source === 'pt' ? unlimitedPicture(id) : null,
    ]);
    const card = toPricedCard(dto, language);
    if (cleanUrl) return { ...card, imageUrl: cleanUrl };
    if (card.imageUrl) loadAhead(card.imageUrl);
    return card;
  };
  try {
    return await fetchIn(language);
  } catch (error) {
    // Some Portuguese cards aren't listed. The English entry is the same card.
    if (language !== 'pt' || !(error instanceof HttpError) || error.status !== 404) throw error;
    return await fetchIn('en');
  }
}

/** Fetches the picture while the scan is still going, so the list has it when it opens. */
function loadAhead(url: string): void {
  const image = new Image();
  // Must match how CardPicture asks for it, or the browser fetches it twice.
  image.crossOrigin = 'anonymous';
  image.src = url;
}

/** Every copy of a card shares one cached request, however many times it is scanned. */
export function usePricedCards(cardIds: string[]) {
  return useQueries({
    queries: cardIds.map((cardId) => {
      const { language, id } = parseCardId(cardId);
      return {
        queryKey: ['priced-card', language, id],
        queryFn: ({ signal }: { signal: AbortSignal }) => fetchPricedCard(language, id, signal),
      };
    }),
  });
}

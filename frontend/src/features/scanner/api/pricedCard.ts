import { useQueries } from '@tanstack/react-query';
import { getJson, HttpError } from '@/shared/http';
import { isSnapshotBuild } from '@/shared/lib/snapshotBuild';
import { parseCardId, toCardId, type Language } from '../domain/language';
import type { PricedCard } from '../domain/price';
import { readSnapshot } from './snapshot';
import { toPricedCard, type CardDto } from './toPricedCard';

const API = 'https://api.tcgdex.net/v2';

async function fetchPricedCard(language: Language, id: string, signal: AbortSignal): Promise<PricedCard> {
  if (isSnapshotBuild) {
    // English and Portuguese share one entry.
    const { card, pictureUrl } = await readSnapshot(language === 'pt' ? id : toCardId(language, id));
    return { ...toPricedCard(card, language), imageUrl: pictureUrl };
  }
  const fetchIn = (source: Language) => getJson<CardDto>(`${API}/${source}/cards/${encodeURI(id)}`, signal);
  try {
    return toPricedCard(await fetchIn(language), language);
  } catch (error) {
    // Some Portuguese cards aren't listed. The English entry is the same card.
    if (language !== 'pt' || !(error instanceof HttpError) || error.status !== 404) throw error;
    return toPricedCard(await fetchIn('en'), language);
  }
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

import { useQueries, useQuery } from '@tanstack/react-query';
import { getJson } from '@/shared/http';
import { toPricedCard, type CardDto } from './toPricedCard';

const pricedCardQuery = (cardId: string) => ({
  queryKey: ['priced-card', cardId],
  queryFn: async ({ signal }: { signal: AbortSignal }) =>
    toPricedCard(await getJson<CardDto>(`https://api.tcgdex.net/v2/en/cards/${encodeURI(cardId)}`, signal)),
});

/** Every copy of a card shares one cached request, however many times it is scanned. */
export function usePricedCard(cardId: string) {
  return useQuery(pricedCardQuery(cardId));
}

export function usePricedCards(cardIds: string[]) {
  return useQueries({ queries: cardIds.map(pricedCardQuery) });
}

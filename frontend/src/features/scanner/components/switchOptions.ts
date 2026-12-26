import { LANGUAGES, type Language } from '../domain/language';
import type { Currency } from '../domain/price';

export const PRICE_SOURCES: { value: Currency; label: string }[] = [
  { value: 'USD', label: 'TCGplayer $' },
  { value: 'EUR', label: 'Cardmarket €' },
];

export const CARD_LANGUAGES = (Object.keys(LANGUAGES) as Language[]).map((value) => ({
  value,
  label: LANGUAGES[value].ownName,
}));

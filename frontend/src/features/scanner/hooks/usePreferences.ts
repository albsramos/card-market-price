import { createPreference } from '@/shared/lib/preference';
import type { Language } from '../domain/language';
import type { Currency } from '../domain/price';

export const useCurrency = createPreference<Currency>('currency', ['USD', 'EUR'], 'USD');

/** The language of the cards being scanned. The camera can't tell it reliably, so the user says it. */
export const useCardLanguage = createPreference<Language>('card-language', ['en', 'pt', 'ja', 'zh-tw'], 'en');

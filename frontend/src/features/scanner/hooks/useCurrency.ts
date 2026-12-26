import { useState } from 'react';
import type { Currency } from '../domain/price';

const KEY = 'currency';

export function useCurrency() {
  const [currency, setCurrency] = useState<Currency>(() => (localStorage.getItem(KEY) === 'EUR' ? 'EUR' : 'USD'));
  const changeCurrency = (next: Currency) => {
    localStorage.setItem(KEY, next);
    setCurrency(next);
  };
  return [currency, changeCurrency] as const;
}

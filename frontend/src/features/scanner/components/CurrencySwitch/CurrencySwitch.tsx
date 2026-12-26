import type { Currency } from '../../domain/price';
import styles from './CurrencySwitch.module.css';

type CurrencySwitchProps = { currency: Currency; onChange: (currency: Currency) => void };

const SOURCES: { currency: Currency; label: string }[] = [
  { currency: 'USD', label: 'TCGplayer $' },
  { currency: 'EUR', label: 'Cardmarket €' },
];

export function CurrencySwitch({ currency, onChange }: CurrencySwitchProps) {
  return (
    <div className={styles.root} role="group" aria-label="Price source">
      {SOURCES.map((source) => (
        <button
          key={source.currency}
          type="button"
          className={styles.source}
          aria-pressed={source.currency === currency}
          onClick={() => onChange(source.currency)}
        >
          {source.label}
        </button>
      ))}
    </div>
  );
}

import { usePricedCards } from '../../api/pricedCard';
import type { Currency } from '../../domain/price';
import type { Finding } from '../../domain/scanLog';
import { CurrencySwitch } from '../CurrencySwitch/CurrencySwitch';
import { ResultRow } from './ResultRow/ResultRow';
import { ResultsTotal } from './ResultsTotal/ResultsTotal';
import styles from './ScanResults.module.css';

type ScanResultsProps = {
  findings: readonly Finding[];
  currency: Currency;
  onCurrencyChange: (currency: Currency) => void;
  onOpen: (finding: Finding) => void;
  onRemove: (key: string) => void;
  onNewScan: () => void;
};

export function ScanResults({ findings, currency, onCurrencyChange, onOpen, onRemove, onNewScan }: ScanResultsProps) {
  // Cards still to be chosen show their first match but don't count towards the total.
  const results = usePricedCards(findings.map((finding) => finding.cardIds[0]!));
  const counted = findings.flatMap((finding, i) => {
    const card = results[i]?.data;
    return card && finding.cardIds.length === 1 ? { card, copies: finding.copies } : [];
  });

  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>{findings.length === 0 ? 'No cards found' : 'Your scan'}</h1>
        {findings.length > 0 && <CurrencySwitch currency={currency} onChange={onCurrencyChange} />}
      </header>
      {findings.length === 0 ? (
        <p className={styles.empty}>Hold the camera about a forearm away, avoid glare, and keep whole cards in view.</p>
      ) : (
        <>
          <ResultsTotal cards={counted} currency={currency} />
          <ul className={styles.list}>
            {findings.map((finding, i) => (
              <ResultRow
                key={finding.key}
                finding={finding}
                card={results[i]?.data}
                isFailed={results[i]?.isError}
                currency={currency}
                onOpen={() => onOpen(finding)}
                onRemove={() => onRemove(finding.key)}
              />
            ))}
          </ul>
        </>
      )}
      <footer className={styles.footer}>
        <button type="button" className={styles.newScan} onClick={onNewScan}>
          New scan
        </button>
      </footer>
    </section>
  );
}

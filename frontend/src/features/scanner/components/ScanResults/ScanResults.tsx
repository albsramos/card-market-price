import { SegmentedControl } from '@/shared/ui/SegmentedControl/SegmentedControl';
import { usePricedCards } from '../../api/pricedCard';
import type { Finding } from '../../domain/scanLog';
import type { View } from '../../domain/tracker';
import { useCurrency } from '../../hooks/usePreferences';
import { PRICE_SOURCES } from '../switchOptions';
import { ResultRow } from './ResultRow/ResultRow';
import { ResultsTotal } from './ResultsTotal/ResultsTotal';
import styles from './ScanResults.module.css';

type ScanResultsProps = {
  findings: readonly Finding[];
  views: ReadonlyMap<string, View>;
  onOpen: (finding: Finding) => void;
  onRemove: (key: string) => void;
  onNewScan: () => void;
};

export function ScanResults({ findings, views, onOpen, onRemove, onNewScan }: ScanResultsProps) {
  const [currency, setCurrency] = useCurrency();
  // Cards still to be chosen show their first match but don't count towards the total.
  const results = usePricedCards(findings.map((finding) => finding.cardIds[0]!));
  const counted = findings.flatMap((finding, i) => {
    const card = results[i]?.data;
    return card && finding.kind === 'identified' ? { card, copies: finding.copies } : [];
  });

  const openCount = findings.reduce((sum, { kind, copies }) => sum + (kind === 'identified' ? 0 : copies), 0);

  return (
    <section className={styles.root}>
      <header className={styles.header}>
        <h1 className={styles.title}>{findings.length === 0 ? 'No cards found' : 'Your scan'}</h1>
        {findings.length > 0 && (
          <SegmentedControl label="Price source" options={PRICE_SOURCES} value={currency} onChange={setCurrency} />
        )}
      </header>
      {findings.length === 0 ? (
        <p className={styles.empty}>Hold the camera about a forearm away, avoid glare, and keep whole cards in view.</p>
      ) : (
        <>
          <ResultsTotal cards={counted} openCount={openCount} currency={currency} />
          <ul className={styles.list}>
            {findings.map((finding, i) => (
              <ResultRow
                key={finding.key}
                finding={finding}
                card={results[i]?.data}
                thumbnail={views.get(finding.cardIds[0]!)?.thumbnail}
                isFailed={results[i]?.isError}
                preferredCurrency={currency}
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

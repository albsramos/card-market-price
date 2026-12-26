import { estimateRange } from '../../../domain/condition';
import {
  formatPrice,
  headlinePrinting,
  isPrintingSensitive,
  pricedCurrency,
  type Currency,
  type PricedCard,
} from '../../../domain/price';
import type { Finding } from '../../../domain/scanLog';
import { CardTags } from '../../CardTags/CardTags';
import styles from './ResultRow.module.css';

type ResultRowProps = {
  finding: Finding;
  card: PricedCard | undefined;
  isFailed?: boolean;
  /** The shop the user prefers. Another is shown if only that one has a price. */
  preferredCurrency: Currency;
  onOpen: () => void;
  onRemove: () => void;
};

const SHOPS: Record<Currency, string> = { USD: 'TCGplayer', EUR: 'Cardmarket' };

export function ResultRow({ finding, card, isFailed = false, preferredCurrency, onOpen, onRemove }: ResultRowProps) {
  if (!card) return <li className={styles.root}>{isFailed ? 'This card could not load.' : 'Loading…'}</li>;

  const isChoice = finding.kind !== 'identified';
  const question = finding.kind === 'suggested' ? 'Confirm' : 'Pick one';
  const currency = pricedCurrency(card, preferredCurrency);
  const range = estimateRange(card, currency);
  // The chosen price source's shop comes first.
  const shops: Currency[] = currency === 'USD' ? ['USD', 'EUR'] : ['EUR', 'USD'];

  return (
    <li className={styles.root}>
      {card.imageUrl && <img className={styles.image} src={card.imageUrl} crossOrigin="anonymous" alt="" />}
      <button type="button" className={styles.name} onClick={onOpen}>
        {card.name}
        {finding.copies > 1 && ` ×${finding.copies}`}
      </button>
      {isChoice ? (
        <button type="button" className={styles.choice} aria-label={`${question}: ${card.name}`} onClick={onOpen}>
          {question}
        </button>
      ) : (
        <p className={styles.price}>
          {range ? formatPrice(range.nearMint, currency) : 'No price'}
          {range && <span className={styles.damaged}>damaged ~{formatPrice(range.damaged, currency)}</span>}
        </p>
      )}
      <div className={styles.about}>
        <CardTags card={card} isVersionShown={finding.kind !== 'ambiguous'} />
        {!isChoice && isPrintingSensitive(card, currency) && (
          <p className={styles.detail}>{headlinePrinting(card, currency)} price. Other printings differ</p>
        )}
      </div>
      <p className={styles.links}>
        {!isChoice &&
          shops.map((shop) => (
            <a key={shop} href={card.shopUrls[shop]} target="_blank" rel="noreferrer">
              {SHOPS[shop]}
            </a>
          ))}
        <button type="button" className={styles.remove} aria-label={`Remove ${card.name}`} onClick={onRemove}>
          Remove
        </button>
      </p>
    </li>
  );
}

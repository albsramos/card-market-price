import { totalRange } from '../../../domain/condition';
import { formatPrice, type Currency, type PricedCard } from '../../../domain/price';
import styles from './ResultsTotal.module.css';

type ResultsTotalProps = {
  cards: { card: PricedCard; copies: number }[];
  /** Cards the user still has to choose a version for. */
  openCount: number;
  currency: Currency;
};

export function ResultsTotal({ cards, openCount, currency }: ResultsTotalProps) {
  const total = totalRange(cards, currency);
  const cardCount = cards.reduce((sum, { copies }) => sum + copies, 0);
  return (
    <div className={styles.root}>
      <p className={styles.amount}>{formatPrice(total.nearMint, currency)}</p>
      <p className={styles.detail}>
        {cardCount} {cardCount === 1 ? 'card' : 'cards'} if near mint. About {formatPrice(total.damaged, currency)} if
        all were damaged.
        {total.unpricedCount > 0 && ` ${total.unpricedCount} not included: no price here.`}
      </p>
      {openCount > 0 && (
        <p className={styles.detail}>
          Not counted yet: {openCount} {openCount === 1 ? 'card' : 'cards'} that need your choice below.
        </p>
      )}
    </div>
  );
}

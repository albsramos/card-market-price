import { totalRange } from '../../../domain/condition';
import { formatPrice, type Currency, type PricedCard } from '../../../domain/price';
import styles from './ResultsTotal.module.css';

type ResultsTotalProps = { cards: { card: PricedCard; copies: number }[]; currency: Currency };

export function ResultsTotal({ cards, currency }: ResultsTotalProps) {
  const total = totalRange(cards, currency);
  const cardCount = cards.reduce((sum, { copies }) => sum + copies, 0);
  return (
    <div className={styles.root}>
      <p className={styles.amount}>{formatPrice(total.nearMint, currency)}</p>
      <p className={styles.detail}>
        {cardCount} {cardCount === 1 ? 'card' : 'cards'} if near mint. About {formatPrice(total.damaged, currency)} if
        all were damaged.
        {total.unpricedCount > 0 && ` ${total.unpricedCount} without a price.`}
      </p>
    </div>
  );
}

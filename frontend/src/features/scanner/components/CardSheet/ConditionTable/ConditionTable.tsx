import { estimateByCondition } from '../../../domain/condition';
import { formatPrice, type Currency, type PricedCard } from '../../../domain/price';
import styles from './ConditionTable.module.css';

type ConditionTableProps = { card: PricedCard; currency: Currency };

export function ConditionTable({ card, currency }: ConditionTableProps) {
  const prices = estimateByCondition(card, currency);
  if (prices.length === 0) return null;
  return (
    <section className={styles.root}>
      <h3 className={styles.title}>By condition</h3>
      <dl className={styles.list}>
        {prices.map((price) => (
          <div key={price.condition} className={styles.row}>
            <dt>{price.condition}</dt>
            <dd className={styles.amount}>
              {price.condition === 'Near mint' ? '' : '~'}
              {formatPrice(price.amount, currency)}
            </dd>
          </div>
        ))}
      </dl>
      <p className={styles.note}>
        Near mint is the going rate. The rest are rough estimates from it, not real sales. Check listings before you buy
        or sell.
      </p>
    </section>
  );
}

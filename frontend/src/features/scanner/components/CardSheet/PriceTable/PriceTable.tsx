import { formatPrice, type Currency, type PricedCard } from '../../../domain/price';
import styles from './PriceTable.module.css';

type PriceTableProps = { source: string; currency: Currency; card: PricedCard };

export function PriceTable({ source, currency, card }: PriceTableProps) {
  const prices = card.prices[currency];
  const updatedAt = card.updatedAt[currency];
  const hasHighest = prices.some((price) => price.high !== null);

  return (
    <table className={styles.root}>
      <caption className={styles.caption}>
        {source}
        {updatedAt && <span className={styles.updated}>{new Date(updatedAt).toLocaleDateString()}</span>}
      </caption>
      <thead>
        <tr>
          <th scope="col">Printing</th>
          <th scope="col">Lowest</th>
          <th scope="col">Market</th>
          {hasHighest && <th scope="col">Highest</th>}
        </tr>
      </thead>
      <tbody>
        {prices.map((price) => (
          <tr key={price.printing}>
            <th scope="row">{price.printing}</th>
            <td>{formatPrice(price.low, currency)}</td>
            <td className={styles.market}>{formatPrice(price.market, currency)}</td>
            {hasHighest && <td>{formatPrice(price.high, currency)}</td>}
          </tr>
        ))}
        {prices.length === 0 && (
          <tr>
            <td colSpan={3}>No prices listed</td>
          </tr>
        )}
      </tbody>
    </table>
  );
}

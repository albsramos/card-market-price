import { formatPrice, headlinePrice, type Currency, type PricedCard } from '../../../domain/price';
import styles from './PrintingChoice.module.css';

type PrintingChoiceProps = { cards: PricedCard[]; currency: Currency; onChoose: (cardId: string) => void };

export function PrintingChoice({ cards, currency, onChoose }: PrintingChoiceProps) {
  return (
    <section>
      <h2 className={styles.title}>Which one is it?</h2>
      <p className={styles.hint}>These look alike. Check the number at the bottom of the card.</p>
      <ul className={styles.list}>
        {cards.map((card) => (
          <li key={card.id}>
            <button type="button" className={styles.option} onClick={() => onChoose(card.id)}>
              {card.imageUrl && <img className={styles.image} src={card.imageUrl} crossOrigin="anonymous" alt="" />}
              <span>
                {card.name} {card.number}
                <span className={styles.set}>{card.setName}</span>
              </span>
              <strong className={styles.price}>{formatPrice(headlinePrice(card, currency), currency)}</strong>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

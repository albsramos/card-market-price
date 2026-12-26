import { formatPrice, headlinePrice, pricedCurrency, type Currency, type PricedCard } from '../../../domain/price';
import type { View } from '../../../domain/tracker';
import { CardPicture } from '../../CardPicture/CardPicture';
import { CardTags } from '../../CardTags/CardTags';
import styles from './PrintingChoice.module.css';

type PrintingChoiceProps = {
  cards: PricedCard[];
  views: ReadonlyMap<string, View>;
  /** The card may not be among these at all. */
  isGuess?: boolean;
  currency: Currency;
  onChoose: (cardId: string) => void;
};

export function PrintingChoice({ cards, views, isGuess = false, currency, onChoose }: PrintingChoiceProps) {
  return (
    <section>
      <h2 className={styles.title}>{isGuess ? 'Is it one of these?' : 'Which one is it?'}</h2>
      <p className={styles.hint}>
        {isGuess
          ? 'We don’t have every card in this language. Compare the number at the bottom. If none match, close this and remove the card from your list.'
          : 'These look alike. Check the number at the bottom of the card.'}
      </p>
      <ul className={styles.list}>
        {cards.map((card) => (
          <li key={card.id}>
            <button type="button" className={styles.option} onClick={() => onChoose(card.id)}>
              <CardPicture url={card.imageUrl} thumbnail={views.get(card.id)?.thumbnail} />
              <span className={styles.name}>
                {card.name}
                <CardTags card={card} isLanguageShown={false} />
              </span>
              <strong className={styles.price}>{priceOf(card, currency)}</strong>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function priceOf(card: PricedCard, preferred: Currency): string {
  const currency = pricedCurrency(card, preferred);
  const price = headlinePrice(card, currency);
  return price === null ? 'No price' : formatPrice(price, currency);
}

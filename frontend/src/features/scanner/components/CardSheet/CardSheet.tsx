import { usePricedCards } from '../../api/pricedCard';
import { pricedCurrency, type Currency } from '../../domain/price';
import type { Finding } from '../../domain/scanLog';
import type { View } from '../../domain/tracker';
import { CardPicture } from '../CardPicture/CardPicture';
import { CardTags } from '../CardTags/CardTags';
import styles from './CardSheet.module.css';
import { ConditionTable } from './ConditionTable/ConditionTable';
import { PriceTable } from './PriceTable/PriceTable';
import { PrintingChoice } from './PrintingChoice/PrintingChoice';

type CardSheetProps = {
  cardIds: string[];
  kind: Finding['kind'];
  views: ReadonlyMap<string, View>;
  currency: Currency;
  onChoose: (cardId: string) => void;
  onClose: () => void;
};

export function CardSheet({ cardIds, kind, views, currency, onChoose, onClose }: CardSheetProps) {
  const results = usePricedCards(cardIds);
  const cards = results.flatMap((result) => result.data ?? []);
  const [card] = cards;
  const isChoice = kind !== 'identified';

  return (
    <dialog className={styles.root} open aria-label="Card details">
      <button type="button" className={styles.close} onClick={onClose}>
        Close
      </button>
      {results.some((result) => result.isError) && <p>Prices could not load. Check your connection.</p>}
      {results.some((result) => result.isPending) && <p>Loading prices…</p>}
      {isChoice && <PrintingChoice cards={cards} views={views} isGuess={kind === 'suggested'} currency={currency} onChoose={onChoose} />}
      {!isChoice && card && (
        <>
          <header className={styles.header}>
            <CardPicture url={card.imageUrl} thumbnail={views.get(card.id)?.thumbnail} />
            <div className={styles.title}>
              <h2 className={styles.name}>{card.name}</h2>
              <CardTags card={card} />
            </div>
          </header>
          <ConditionTable card={card} currency={pricedCurrency(card, currency)} />
          <PriceTable source="TCGplayer" currency="USD" card={card} />
          <PriceTable source="Cardmarket" currency="EUR" card={card} />
          <p className={styles.note}>
            Lowest and highest are what sellers ask, in any condition. They are not prices for a damaged or mint copy.
          </p>
        </>
      )}
    </dialog>
  );
}

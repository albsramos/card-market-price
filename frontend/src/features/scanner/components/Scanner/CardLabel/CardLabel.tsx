import type { CSSProperties } from 'react';
import { usePricedCards } from '../../../api/pricedCard';
import { estimateRange } from '../../../domain/condition';
import { centerOf } from '../../../domain/geometry';
import { formatPrice, type Currency } from '../../../domain/price';
import type { VisibleCard } from '../../../engine/ScannerEngine';
import styles from './CardLabel.module.css';

type CardLabelProps = {
  card: VisibleCard;
  frame: { width: number; height: number };
  currency: Currency;
  onSelect: (selection: { key: string; cardIds: string[] }) => void;
};

export function CardLabel({ card, frame, currency, onSelect }: CardLabelProps) {
  const { verdict } = card;
  const cardIds = verdict.kind === 'identified' ? [verdict.cardId] : verdict.kind === 'ambiguous' ? verdict.cardIds : [];
  const [first] = usePricedCards(cardIds);
  if (!first) return null;

  const [x, y] = centerOf(card.quad);
  const position = { '--x': `${(x / frame.width) * 100}%`, '--y': `${(y / frame.height) * 100}%` } as CSSProperties;
  const isChoice = cardIds.length > 1;
  const range = first.data && !isChoice ? estimateRange(first.data, currency) : null;
  const price = range ? formatPrice(range.nearMint, currency) : 'No price';
  const text = isChoice ? `${cardIds.length} matches` : first.isPending ? '…' : price;

  return (
    <button
      type="button"
      className={styles.root}
      style={position}
      data-state={verdict.kind}
      aria-label={first.data ? `${first.data.name}, ${text}` : text}
      onClick={() => onSelect({ key: cardIds.toSorted().join('|'), cardIds })}
    >
      {text}
      {range && <span className={styles.damaged}>damaged ~{formatPrice(range.damaged, currency)}</span>}
    </button>
  );
}

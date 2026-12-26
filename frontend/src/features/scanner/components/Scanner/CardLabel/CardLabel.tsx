import type { CSSProperties } from 'react';
import { usePricedCards } from '../../../api/pricedCard';
import { estimateRange } from '../../../domain/condition';
import { centerOf } from '../../../domain/geometry';
import { cardIdsOf, isSettled } from '../../../domain/identity';
import { LANGUAGES, type Script } from '../../../domain/language';
import { formatPrice, pricedCurrency, type Currency } from '../../../domain/price';
import type { Finding } from '../../../domain/scanLog';
import { keyOf } from '../../../domain/sessionMemory';
import type { VisibleCard } from '../../../engine/ScannerEngine';
import styles from './CardLabel.module.css';

const SCRIPT_NAMES: Record<Script, string> = { latin: 'English or Portuguese', ja: 'Japanese', 'zh-tw': 'Chinese' };

type CardLabelProps = {
  card: VisibleCard;
  frame: { width: number; height: number };
  preferredCurrency: Currency;
  onSelect: (selection: Pick<Finding, 'key' | 'cardIds' | 'kind'>) => void;
};

export function CardLabel({ card, frame, preferredCurrency, onSelect }: CardLabelProps) {
  const { verdict } = card;
  const cardIds = isSettled(verdict) ? cardIdsOf(verdict) : [];
  const [first] = usePricedCards(cardIds);

  const [x, y] = centerOf(card.quad);
  const position = { '--x': `${(x / frame.width) * 100}%`, '--y': `${(y / frame.height) * 100}%` } as CSSProperties;
  if (verdict.kind === 'unlisted' || verdict.kind === 'otherLanguage') {
    const isUnlisted = verdict.kind === 'unlisted';
    return (
      <span className={styles.root} style={position} data-state={verdict.kind}>
        {isUnlisted ? 'Not in our list' : `Looks ${SCRIPT_NAMES[verdict.script]}`}
        <span className={styles.damaged}>{isUnlisted ? LANGUAGES[verdict.language].name : 'Switch language at the top'}</span>
      </span>
    );
  }
  if (!first || !isSettled(verdict)) return null;

  const currency = first.data ? pricedCurrency(first.data, preferredCurrency) : preferredCurrency;
  const isChoice = verdict.kind !== 'identified';
  const range = first.data && !isChoice ? estimateRange(first.data, currency) : null;
  const price = range ? formatPrice(range.nearMint, currency) : 'No price';
  const question = verdict.kind === 'suggested' ? 'Tap to confirm' : `${cardIds.length} matches`;
  const text = isChoice ? question : first.isPending ? '…' : price;

  return (
    <button
      type="button"
      className={styles.root}
      style={position}
      data-state={verdict.kind}
      aria-label={first.data ? `${first.data.name}, ${text}` : text}
      onClick={() => onSelect({ key: keyOf(verdict), cardIds, kind: verdict.kind })}
    >
      {first.data && first.data.language !== 'en' && (
        <span className={styles.language}>{LANGUAGES[first.data.language].tag} </span>
      )}
      {text}
      {range && <span className={styles.damaged}>damaged ~{formatPrice(range.damaged, currency)}</span>}
    </button>
  );
}

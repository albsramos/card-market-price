import type { VisibleCard } from '../../../engine/ScannerEngine';
import styles from './CardOutlines.module.css';

type CardOutlinesProps = {
  cards: VisibleCard[];
  frame: { width: number; height: number };
};

export function CardOutlines({ cards, frame }: CardOutlinesProps) {
  return (
    <svg className={styles.root} viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true">
      {cards.map((card) => (
        <polygon
          key={card.trackId}
          className={styles.outline}
          data-state={card.verdict.kind}
          points={card.quad.map((point) => point.join(',')).join(' ')}
        />
      ))}
    </svg>
  );
}

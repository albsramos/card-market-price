import { cornerMarks } from '../../../domain/cornerMarks';
import type { VisibleCard } from '../../../engine/ScannerEngine';
import styles from './CardCorners.module.css';

type CardCornersProps = {
  cards: VisibleCard[];
  frame: { width: number; height: number };
};

export function CardCorners({ cards, frame }: CardCornersProps) {
  return (
    <svg className={styles.root} viewBox={`0 0 ${frame.width} ${frame.height}`} aria-hidden="true">
      {cards.map((card) => {
        const marks = cornerMarks(card.quad);
        return (
          <g key={card.trackId} className={styles.card} data-state={card.verdict.kind}>
            {/* Two wide faint lines make the glow. A blur filter would be too slow for every frame on a phone. */}
            <path className={styles.halo} d={marks} />
            <path className={styles.glow} d={marks} />
            <path className={styles.line} d={marks} />
          </g>
        );
      })}
    </svg>
  );
}

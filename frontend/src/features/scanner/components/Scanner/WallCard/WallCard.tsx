import { useState, type CSSProperties } from 'react';
import { drawCard } from './deck';
import styles from './WallCard.module.css';

type WallCardProps = { row: number };

export function WallCard({ row }: WallCardProps) {
  const [picture, setPicture] = useState(drawCard);
  return (
    <img
      className={styles.root}
      style={{ '--row': row } as CSSProperties}
      src={picture}
      crossOrigin="anonymous"
      decoding="async"
      alt=""
      // Each round starts and ends out of sight, so the swap is never seen.
      onAnimationIteration={() => setPicture(drawCard())}
    />
  );
}

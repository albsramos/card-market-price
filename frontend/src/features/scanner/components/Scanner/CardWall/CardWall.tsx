import { useSyncExternalStore, type CSSProperties } from 'react';
import { WallCard } from '../WallCard/WallCard';
import styles from './CardWall.module.css';
import { measureWall, subscribeToResize } from './wallLayout';

/**
 * Decoration for the start screen: a tilted wall of random cards sliding up without end. Only enough cards to fill
 * the screen exist. Each one that leaves at the top comes back at the bottom with a new picture.
 */
export function CardWall() {
  const [columns, rows, cardWidth] = useSyncExternalStore(subscribeToResize, measureWall).split(' ').map(Number);

  return (
    <div
      className={styles.root}
      style={{ '--rows': rows, '--card-width': `${cardWidth}px` } as CSSProperties}
      aria-hidden="true"
    >
      <div className={styles.wall}>
        {Array.from({ length: columns! }, (_, column) => (
          <div key={column} className={styles.column}>
            {Array.from({ length: rows! }, (_, row) => (
              <WallCard key={row} row={row} />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

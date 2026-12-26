import type { ReactNode } from 'react';
import styles from './StatusBar.module.css';

type StatusBarProps = { foundCount: number; waitingCount: number; children: ReactNode; onFinish: () => void };

export function StatusBar({ foundCount, waitingCount, children, onFinish }: StatusBarProps) {
  return (
    <div className={styles.root}>
      <p className={styles.status}>
        <strong>{foundCount}</strong> found
        {waitingCount > 0 && <span className={styles.waiting}>Looking up {waitingCount} more…</span>}
      </p>
      {children}
      <button type="button" className={styles.finish} onClick={onFinish}>
        Finish scan
      </button>
    </div>
  );
}

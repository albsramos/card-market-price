import styles from './ReadingPanel.module.css';

type ReadingPanelProps = {
  /** From 0 to 1. */
  progress: number;
  foundCount: number;
  onStop: () => void;
};

export function ReadingPanel({ progress, foundCount, onStop }: ReadingPanelProps) {
  return (
    <section className={styles.root}>
      <h1 className={styles.title}>Reading your cards</h1>
      <progress className={styles.bar} value={progress} aria-label="Progress" />
      <p className={styles.text} role="status">
        {foundCount === 0 ? 'Looking for cards…' : `${foundCount} found so far`}
      </p>
      <button type="button" className={styles.stop} onClick={onStop}>
        Stop and show results
      </button>
    </section>
  );
}

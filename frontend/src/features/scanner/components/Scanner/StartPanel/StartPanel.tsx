import styles from './StartPanel.module.css';

type StartPanelProps = { isStarting?: boolean; error: string | null; onStart: () => void };

export function StartPanel({ isStarting = false, error, onStart }: StartPanelProps) {
  return (
    <section className={styles.root}>
      <h1 className={styles.title}>What are these cards worth?</h1>
      <p className={styles.text}>Point your camera at any card and get its price right away.</p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      <button type="button" className={styles.start} disabled={isStarting} onClick={onStart}>
        {isStarting ? 'Loading scanner…' : 'Scan cards'}
      </button>
    </section>
  );
}

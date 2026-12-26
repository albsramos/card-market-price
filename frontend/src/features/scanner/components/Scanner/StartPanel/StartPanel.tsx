import type { ReactNode } from 'react';
import styles from './StartPanel.module.css';

type StartPanelProps = {
  isStarting?: boolean;
  error: string | null;
  onStart: () => void;
  onPickFile: (file: File) => void;
  /** The card language switch. */
  children: ReactNode;
};

export function StartPanel({ isStarting = false, error, onStart, onPickFile, children }: StartPanelProps) {
  return (
    <section className={styles.root}>
      <h1 className={styles.title}>What are these cards worth?</h1>
      <p className={styles.text}>Point your camera at any card and get its price right away.</p>
      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}
      {children}
      <button type="button" className={styles.start} disabled={isStarting} onClick={onStart}>
        {isStarting ? 'Loading scanner…' : 'Scan cards'}
      </button>
      <label className={styles.pick} data-disabled={isStarting}>
        Use a photo or video
        <input
          className={styles.file}
          type="file"
          accept="image/*,video/*"
          disabled={isStarting}
          onChange={(event) => {
            const [file] = event.target.files ?? [];
            if (file) onPickFile(file);
          }}
        />
      </label>
    </section>
  );
}

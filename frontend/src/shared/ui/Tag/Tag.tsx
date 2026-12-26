import type { ReactNode } from 'react';
import styles from './Tag.module.css';

type TagProps = {
  variant?: 'secondary' | 'outline' | 'shiny';
  children: ReactNode;
};

/** A short label for one fact about something. */
export function Tag({ variant = 'secondary', children }: TagProps) {
  return (
    <span className={styles.root} data-variant={variant}>
      {children}
    </span>
  );
}

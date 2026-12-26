import { cardIdsOf, type Settled } from './identity';
import { keyOf } from './sessionMemory';

/** One line of the finished scan. */
export type Finding = {
  key: string;
  cardIds: string[];
  /** `identified` is certain. For the others the user picks from `cardIds`. */
  kind: Settled['kind'];
  /** Most copies in view at the same moment. Copies on different pages look the same, so this can be too low. */
  copies: number;
};

/** Everything found in this scan, in the order it was found. */
export class ScanLog {
  private list: Finding[] = [];
  /** Copies of an unsure line that the user has already told apart. */
  private readonly picked = new Map<string, number>();
  /** Copies in the frame before. An extra copy counts once two frames in a row show it. */
  private lastCopies = new Map<string, number>();

  get findings(): readonly Finding[] {
    return this.list;
  }

  /** Records the settled cards visible in one frame. Each copy must have been read, so lookalikes don't count. */
  add(visible: Settled[]): void {
    const counts = new Map<string, { verdict: Settled; copies: number }>();
    for (const verdict of visible) {
      const key = keyOf(verdict);
      counts.set(key, { verdict, copies: (counts.get(key)?.copies ?? 0) + 1 });
    }
    for (const [key, { verdict, copies }] of counts) {
      const known = this.list.find((finding) => finding.key === key);
      const picked = this.picked.get(key) ?? 0;
      if (!known && copies > picked) this.list = [...this.list, { key, cardIds: cardIdsOf(verdict), kind: verdict.kind, copies: 1 }];
      const steady = Math.min(copies, this.lastCopies.get(key) ?? 0) - picked;
      if (known && steady > known.copies) this.replace(key, { ...known, copies: steady });
    }
    this.lastCopies = new Map([...counts].map(([key, { copies }]) => [key, copies]));
  }

  /**
   * The user said which card one copy is. It joins an existing line for that card. True if no unsure copy is left.
   */
  resolve(key: string, cardId: string): boolean {
    const finding = this.list.find((item) => item.key === key);
    if (!finding || key === cardId) return true;
    const existing = this.list.find((item) => item.key === cardId);
    const copies = 1 + (existing?.copies ?? 0);
    const merged: Finding = { key: cardId, cardIds: [cardId], kind: 'identified', copies };
    const rest: Finding[] = finding.copies > 1 ? [{ ...finding, copies: finding.copies - 1 }] : [];
    this.list = this.list
      .filter((item) => item !== existing)
      .flatMap((item) => (item === finding ? [merged, ...rest] : item));
    if (rest.length > 0) this.picked.set(key, (this.picked.get(key) ?? 0) + 1);
    return rest.length === 0;
  }

  remove(key: string): void {
    this.list = this.list.filter((finding) => finding.key !== key);
  }

  clear(): void {
    this.list = [];
    this.lastCopies.clear();
    this.picked.clear();
  }

  private replace(key: string, next: Finding): void {
    this.list = this.list.map((finding) => (finding.key === key ? next : finding));
  }
}

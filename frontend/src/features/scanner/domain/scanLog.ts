import { keyOf, type Settled } from './sessionMemory';

/** One line of the finished scan. More than one id means the printings were too alike to tell apart. */
export type Finding = {
  key: string;
  cardIds: string[];
  /** Most copies in view at the same moment. Copies on different pages look the same, so this can be too low. */
  copies: number;
};

/** Frames in a row that must show an extra copy before it counts. A bad frame can show one card twice. */
const FRAMES_TO_COUNT_COPY = 4;

/** Everything found in this scan, in the order it was found. */
export class ScanLog {
  private list: Finding[] = [];
  private readonly streaks = new Map<string, number>();

  get findings(): readonly Finding[] {
    return this.list;
  }

  /** Records the settled cards visible in one frame. */
  add(visible: Settled[]): void {
    const counts = new Map<string, { verdict: Settled; copies: number }>();
    for (const verdict of visible) {
      const key = keyOf(verdict);
      counts.set(key, { verdict, copies: (counts.get(key)?.copies ?? 0) + 1 });
    }
    for (const [key, { verdict, copies }] of counts) {
      const known = this.list.find((finding) => finding.key === key);
      if (!known) this.list = [...this.list, { key, cardIds: cardIdsOf(verdict), copies: 1 }];
      const streak = copies > (known?.copies ?? 1) ? (this.streaks.get(key) ?? 0) + 1 : 0;
      this.streaks.set(key, streak);
      if (known && streak >= FRAMES_TO_COUNT_COPY) this.replace(key, { ...known, copies: known.copies + 1 });
    }
    for (const key of this.streaks.keys()) if (!counts.has(key)) this.streaks.delete(key);
  }

  /** The user said which printing it is. Joins an existing line for that card. */
  resolve(key: string, cardId: string): void {
    const finding = this.list.find((item) => item.key === key);
    if (!finding || key === cardId) return;
    const existing = this.list.find((item) => item.key === cardId);
    const merged = { key: cardId, cardIds: [cardId], copies: finding.copies + (existing?.copies ?? 0) };
    this.list = this.list.filter((item) => item !== existing);
    this.replace(key, merged);
  }

  remove(key: string): void {
    this.list = this.list.filter((finding) => finding.key !== key);
  }

  clear(): void {
    this.list = [];
    this.streaks.clear();
  }

  private replace(key: string, next: Finding): void {
    this.list = this.list.map((finding) => (finding.key === key ? next : finding));
  }
}

function cardIdsOf(verdict: Settled): string[] {
  return verdict.kind === 'identified' ? [verdict.cardId] : verdict.cardIds;
}

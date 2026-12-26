import { cardIdsOf, type Settled } from './identity';
import { keyOf, pictureKeyOf } from './sessionMemory';

/** One line of the finished scan. */
export type Finding = {
  key: string;
  cardIds: string[];
  /** `identified` is certain. For the others the user picks from `cardIds`. */
  kind: Settled['kind'];
  /** Most copies in view at the same moment. Copies on different pages look the same, so this can be too low. */
  copies: number;
};

/** `from` says how many of the copies were told apart from an unsure line, by their number or by the user. */
type Entry = Finding & { from?: { key: string; copies: number } };

/**
 * Everything found in this scan, in the order it was found. An unsure line counts every copy that looks like it. What
 * it shows is that number minus the copies that were told apart since.
 */
export class ScanLog {
  private list: Entry[] = [];
  /** Copies in the frame before. An extra copy counts once two frames in a row show it. */
  private lastCopies = new Map<string, number>();

  get findings(): readonly Finding[] {
    return this.list.flatMap(({ key, cardIds, kind, copies }) => {
      const open = copies - this.toldApart(key);
      return open > 0 ? { key, cardIds, kind, copies: open } : [];
    });
  }

  /** Records the settled cards visible in one frame. Each copy must have been read, so lookalikes don't count. */
  add(visible: Settled[]): void {
    const counts = new Map<string, { entry: Entry; copies: number }>();
    const count = (entry: Entry) => counts.set(entry.key, { entry, copies: (counts.get(entry.key)?.copies ?? 0) + 1 });
    // Unsure cards last: their order says which version is likelier.
    for (const verdict of visible.toSorted((a, b) => Number(a.kind === 'ambiguous') - Number(b.kind === 'ambiguous'))) {
      const key = keyOf(verdict);
      const pictureKey = pictureKeyOf(verdict);
      const entry: Entry = { key, cardIds: cardIdsOf(verdict), kind: verdict.kind, copies: 1 };
      if (pictureKey === key) {
        count(entry);
      } else {
        count({ key: pictureKey, cardIds: pictureKey.split('|'), kind: 'ambiguous', copies: 1 });
        count({ ...entry, from: { key: pictureKey, copies: 1 } });
      }
    }
    for (const [key, { entry, copies }] of counts) {
      const known = this.list.find((item) => item.key === key);
      if (!known) {
        this.insert(entry);
        continue;
      }
      const steady = Math.max(known.copies, Math.min(copies, this.lastCopies.get(key) ?? 0));
      const from = known.from && { ...known.from, copies: known.from.copies + steady - known.copies };
      // The likelier version of an unsure card, which goes first, may have changed.
      this.replace({ ...known, cardIds: entry.cardIds, copies: steady, from });
    }
    this.lastCopies = new Map([...counts].map(([key, { copies }]) => [key, copies]));
  }

  /**
   * The user said which card one copy is. It joins an existing line for that card. True if no unsure copy is left.
   */
  resolve(key: string, cardId: string): boolean {
    const finding = this.findings.find((item) => item.key === key);
    if (!finding || key === cardId) return true;
    const known = this.list.find((item) => item.key === cardId);
    if (known) {
      const told = known.from?.key === key ? known.from.copies : 0;
      this.replace({ ...known, copies: known.copies + 1, from: { key, copies: told + 1 } });
    } else {
      this.insert({ key: cardId, cardIds: [cardId], kind: 'identified', copies: 1, from: { key, copies: 1 } });
    }
    return finding.copies === 1;
  }

  remove(key: string): void {
    const removed = this.list.find((item) => item.key === key);
    // Copies told apart from an unsure line must not turn up in it again.
    this.list = this.list.flatMap((item) => {
      if (item === removed) return this.toldApart(key) > 0 ? { ...item, copies: this.toldApart(key) } : [];
      if (item.key === removed?.from?.key) return { ...item, copies: item.copies - removed.from.copies };
      return item;
    });
  }

  clear(): void {
    this.list = [];
    this.lastCopies.clear();
  }

  private toldApart(key: string): number {
    return this.list.reduce((sum, { from }) => sum + (from?.key === key ? from.copies : 0), 0);
  }

  /** A card told apart from an unsure line takes its place in the list. */
  private insert(entry: Entry): void {
    const place = this.list.findIndex((item) => item.key === entry.from?.key);
    this.list = place === -1 ? [...this.list, entry] : this.list.toSpliced(place, 0, entry);
  }

  private replace(next: Entry): void {
    this.list = this.list.map((item) => (item.key === next.key ? next : item));
  }
}

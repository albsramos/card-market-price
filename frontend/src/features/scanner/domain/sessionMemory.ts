import { similarity, type Signature } from './signature';
import type { Settled } from './identity';

/** Identifies an answer: the card id, all possible ids joined, or the best guess marked as unconfirmed. */
export function keyOf(verdict: Settled): string {
  if (verdict.kind === 'suggested') return `?${verdict.cardIds[0]}`;
  return verdict.kind === 'identified' ? verdict.cardId : verdict.cardIds.toSorted().join('|');
}

/** Identifies what a card looks like. Twins share it, whichever one the number says it is. */
export function pictureKeyOf(verdict: Settled): string {
  return keyOf(pictureOf(verdict));
}

/** The answer without what the number added. */
function pictureOf(verdict: Settled): Settled {
  if (verdict.kind !== 'identified' || !verdict.twinIds) return verdict;
  return { kind: 'ambiguous', cardIds: [verdict.cardId, ...verdict.twinIds], areTwins: true };
}

/** `view` is the stored look that matched. */
export type Recalled = { verdict: Settled; view: Signature };

type Memory = { key: string; verdict: Settled; signatures: Signature[] };

export const RECALL = { minSimilarity: 0.9, minLead: 0.04, maxViewsPerCard: 6 };

/**
 * Cards already settled in this session, by how they look. When the camera comes back to one, `recall` returns
 * the earlier answer so the card never enters the identification queue again. A twin is only remembered as one of the
 * pair, because the next card that looks like it may be the other one.
 */
export class SessionMemory {
  private readonly memories = new Map<string, Memory>();

  get size(): number {
    return this.memories.size;
  }

  remember(answer: Settled, signature: Signature): void {
    const verdict = pictureOf(answer);
    const key = keyOf(verdict);
    const memory = this.memories.get(key) ?? { key, verdict, signatures: [] };
    memory.verdict = verdict;
    // Keep only views that add something: a new angle or different light.
    const isNewView = memory.signatures.every((known) => similarity(known, signature) < 0.97);
    if (isNewView) memory.signatures = [...memory.signatures, signature].slice(-RECALL.maxViewsPerCard);
    this.memories.set(key, memory);
  }

  /** Replaces an earlier answer, e.g. when the user picks one of several possible printings. */
  resolve(key: string, cardId: string): void {
    const signatures = this.memories.get(key)?.signatures ?? [];
    this.memories.delete(key);
    for (const signature of signatures) this.remember({ kind: 'identified', cardId }, signature);
  }

  /** Null unless one remembered card clearly fits better than every other one. */
  recall(signature: Signature): Recalled | null {
    let best: Recalled | null = null;
    let bestScore = 0;
    let runnerUp = 0;
    for (const memory of this.memories.values()) {
      let score = 0;
      let view = memory.signatures[0]!;
      for (const known of memory.signatures) {
        const likeness = similarity(known, signature);
        if (likeness <= score) continue;
        score = likeness;
        view = known;
      }
      if (score > bestScore) {
        runnerUp = bestScore;
        bestScore = score;
        best = { verdict: memory.verdict, view };
      } else if (score > runnerUp) {
        runnerUp = score;
      }
    }
    if (!best || bestScore < RECALL.minSimilarity || bestScore - runnerUp < RECALL.minLead) return null;
    return best;
  }

  clear(): void {
    this.memories.clear();
  }
}

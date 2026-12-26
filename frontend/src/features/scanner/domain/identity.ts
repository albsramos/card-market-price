export type Candidate = { cardId: string; score: number };

export type Verdict =
  | { kind: 'undecided' }
  | { kind: 'identified'; cardId: string }
  | { kind: 'ambiguous'; cardIds: string[] };

/** Measured against all English cards, on simulated shots and on real binder footage. See docs/recognition.md. */
export const IDENTITY = {
  /** Below this similarity the crop is not trusted at all: glare, a card back, or a card not in the index. */
  minScore: 0.25,
  /** Lead over second place that is convincing from a single frame. */
  decisiveMargin: 0.1,
  /** Lead that is enough once `votesNeeded` frames agree. */
  agreedMargin: 0.05,
  votesNeeded: 2,
  maxReads: 5,
  /** Only a good match that ties is worth asking about: the same picture printed in several sets. */
  minChoiceScore: 0.4,
  maxChoices: 4,
};

/** Combines the reads of one physical card, taken from different frames, into a decision. */
export function decide(reads: Candidate[][]): Verdict {
  const usable = reads.filter((read) => (read[0]?.score ?? 0) >= IDENTITY.minScore);
  const last = usable.at(-1);
  if (!last) return { kind: 'undecided' };

  if (last[0]!.score - (last[1]?.score ?? 0) >= IDENTITY.decisiveMargin) {
    return { kind: 'identified', cardId: last[0]!.cardId };
  }

  const ranking = averageScores(usable);
  const [first, second] = ranking;
  const votes = usable.filter((read) => read[0]!.cardId === first!.cardId).length;
  const lead = first!.score - (second?.score ?? 0);
  if (votes >= IDENTITY.votesNeeded && lead >= IDENTITY.agreedMargin) {
    return { kind: 'identified', cardId: first!.cardId };
  }

  if (usable.length < IDENTITY.maxReads || first!.score < IDENTITY.minChoiceScore) return { kind: 'undecided' };
  const close = ranking.filter((c) => first!.score - c.score < IDENTITY.agreedMargin);
  return { kind: 'ambiguous', cardIds: close.slice(0, IDENTITY.maxChoices).map((c) => c.cardId) };
}

/** A card missing from a read counts as that read's lowest score, so one lucky read can't win. */
function averageScores(reads: Candidate[][]): Candidate[] {
  const ids = new Set(reads.flatMap((read) => read.map((c) => c.cardId)));
  return [...ids]
    .map((cardId) => {
      const total = reads.reduce(
        (sum, read) => sum + (read.find((c) => c.cardId === cardId)?.score ?? read.at(-1)!.score),
        0,
      );
      return { cardId, score: total / reads.length };
    })
    .sort((a, b) => b.score - a.score);
}

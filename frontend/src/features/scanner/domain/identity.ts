import { LANGUAGES, type Language, type Script } from './language';

/** `twinIds` are cards with the same picture in the same set: a holo and its plain version. */
export type Candidate = { cardId: string; score: number; twinIds?: string[] };

/**
 * What one frame said about one card. Candidates are all in `language`, the one the user is scanning. `looksLike` is
 * the script the picture seems to show, or null when that isn't clear.
 */
export type Read = { language: Language; looksLike: Script | null; candidates: Candidate[] };

export type Verdict =
  | { kind: 'undecided' }
  /** Not in our list. Only said for Japanese and Chinese cards, where many are missing. */
  | { kind: 'unlisted'; language: Language }
  /** Seems to be in another language than the one being scanned. Its price would be wrong, so none is shown. */
  | { kind: 'otherLanguage'; script: Script }
  /** `twinIds` are the versions that its printed number ruled out. */
  | { kind: 'identified'; cardId: string; twinIds?: string[] }
  /** Twins look the same but have different numbers, so reading the number can still settle it. */
  | { kind: 'ambiguous'; cardIds: string[]; areTwins?: boolean }
  /** Best guesses, most likely first. The user confirms before any price is shown. */
  | { kind: 'suggested'; cardIds: string[] };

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
  minChoiceScore: 0.3,
  maxChoices: 4,
  /** Reads without a match before a Japanese or Chinese card is called unlisted. Many have no picture to match. */
  readsToUnlist: 3,
  maxSuggestions: 3,
  /** Reads that must look like another language before saying so. Blurry frames get it wrong about 1 time in 10. */
  readsToDoubtLanguage: 3,
  /** Lead in log probability that settles which number is printed, summed over the reads of a card. No read adds more. */
  numberLead: 12,
  /** Reads below this don't look like either number: glare, a finger, or too blurry. */
  minNumberFit: -3,
};

export type Settled = Extract<Verdict, { kind: 'identified' | 'ambiguous' | 'suggested' }>;

export function isSettled(verdict: Verdict): verdict is Settled {
  return verdict.kind === 'identified' || verdict.kind === 'ambiguous' || verdict.kind === 'suggested';
}

export function cardIdsOf(verdict: Settled): string[] {
  return verdict.kind === 'identified' ? [verdict.cardId] : verdict.cardIds;
}

/** Most Japanese and Chinese cards have no picture to match. */
export function isPartlyListed(language: Language): boolean {
  return LANGUAGES[language].script !== 'latin';
}

/**
 * Japanese and Chinese matches are only ever suggested. Most of those cards have no picture in our list, and a
 * missing card scores as well against a lookalike as a listed one does against itself.
 */
export function decideFor(language: Language, reads: Candidate[][]): Verdict {
  const verdict = decide(reads);
  if (!isPartlyListed(language) || !isSettled(verdict)) return verdict;
  const [first] = cardIdsOf(verdict);
  const others = averageScores(reads).map((c) => c.cardId).filter((cardId) => cardId !== first);
  return { kind: 'suggested', cardIds: [first!, ...others].slice(0, IDENTITY.maxSuggestions) };
}

/**
 * Combines the reads of one physical card, taken from different frames, into a decision. A card with a twin is never
 * certain: the picture is the same and the price is not.
 */
export function decide(reads: Candidate[][]): Verdict {
  // Twins would tie with each other forever, so the best one stands for both until the picture is settled.
  const verdict = decideByPicture(reads.map(withoutTwins));
  if (verdict.kind !== 'identified') return verdict;
  // Likelier version first.
  const all = reads.flat();
  const scoreOf = (id: string) => all.reduce((sum, c) => sum + (c.cardId === id ? c.score : 0), 0);
  const cardIds = all
    .map((c) => [c.cardId, ...(c.twinIds ?? [])])
    .find((group) => group.includes(verdict.cardId))!
    .sort((a, b) => scoreOf(b) - scoreOf(a));
  return cardIds.length > 1 ? { kind: 'ambiguous', cardIds, areTwins: true } : verdict;
}

/** How well a printed number fits each twin, as log probabilities by card id. */
export type NumberRead = Record<string, number>;

/** What the number reads of one card add up to: the twins, likeliest first, and whether that settles it. */
export function decideByNumber(cardIds: string[], reads: NumberRead[]): { cardIds: string[]; isSure: boolean } {
  const totalOf = (cardId: string) =>
    reads.reduce((sum, read) => {
      const lead = read[cardId]! - Math.max(...Object.values(read));
      return sum + Math.max(lead, -IDENTITY.numberLead);
    }, 0);
  const ranked = cardIds.toSorted((a, b) => totalOf(b) - totalOf(a));
  return { cardIds: ranked, isSure: totalOf(ranked[0]!) - totalOf(ranked[1]!) >= IDENTITY.numberLead };
}

/** The first of each pair, in a fixed order, so that two reads agree whichever twin came first. */
function withoutTwins(read: Candidate[]): Candidate[] {
  const seen = new Set<string>();
  return read.flatMap((candidate) => {
    const group = [candidate.cardId, ...(candidate.twinIds ?? [])].sort();
    const [cardId] = group;
    if (seen.has(cardId!)) return [];
    seen.add(cardId!);
    return [{ cardId: cardId!, score: candidate.score, twinIds: group.slice(1) }];
  });
}

function decideByPicture(reads: Candidate[][]): Verdict {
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

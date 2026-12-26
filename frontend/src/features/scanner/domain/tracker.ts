import { areaOf, boxOf, centerOf, coverage, distance, isInsideFrame, lerpQuad, type Quad } from './geometry';
import { cardIdsOf, decideFor, IDENTITY, isPartlyListed, isSettled, type Candidate, type Read, type Verdict } from './identity';
import { LANGUAGES } from './language';
import { ScanLog } from './scanLog';
import { keyOf, SessionMemory } from './sessionMemory';
import { similarity, type Signature } from './signature';

export type Detection = { quad: Quad; signature: Signature; sharpness: number };

export type Track = {
  id: number;
  /** Smoothed, for drawing. */
  quad: Quad;
  /** Exactly where the card is in the latest frame, for reading it. */
  exactQuad: Quad;
  signature: Signature;
  /** How the card looked when tracking began, or when it was identified. Never updated, so a label can't drift. */
  anchor: Signature;
  sharpness: number;
  verdict: Verdict;
  /** The answer came from reading this card, not only from the session memory. */
  isRead: boolean;
  /** The memory was wrong about this card once, so it is not asked again. */
  isMemoryWrong: boolean;
  reads: Candidate[][];
  lastSeenAt: number;
  /** Earliest time this card may be read again after reads that gave nothing. */
  retryAt: number;
  failedReads: number;
  /** Reads that looked like another language, minus those that didn't. */
  languageDoubts: number;
  /** Frames in a row where the picture no longer looked like this card. */
  strangeFrames: number;
};

export const TRACKING = {
  /** How far a card may move between frames, in card widths. */
  maxJump: 0.6,
  /**
   * Below this likeness to the anchor it is another card (a flipped page, a neighbour after a fast pan). Measured on
   * simulated pages: the same card scores 0.70 or more in 99% of cases, different ones under 0.70 in 99%.
   */
  sameCardSimilarity: 0.7,
  /** Views this close to the anchor are safe to add to the session memory. */
  memorableSimilarity: 0.85,
  strangeFramesAllowed: 1,
  /** Cards side by side barely overlap, even on a tilted page. More than this is the same card found twice. */
  maxCopyOverlap: 0.2,
  /** Different cards may lie partly on top of each other. */
  maxCardOverlap: 0.6,
  keepUnseenMs: 600,
  /** Long enough to hide a single missed frame, short enough that labels don't hang in the air after a pan. */
  showUnseenMs: 250,
  unsureRetryMs: 1000,
  smoothing: 0.6,
  minSharpness: 12,
  minCardWidth: 48,
};

type Frame = { width: number; height: number; now: number };

/**
 * Follows physical cards from frame to frame and decides which still need identifying. A card is read until its
 * verdict settles, then never again; one that returns after leaving the view is recognised by SessionMemory.
 */
export class Tracker {
  private list: Track[] = [];
  private nextId = 1;
  readonly memory = new SessionMemory();
  readonly log = new ScanLog();

  get tracks(): readonly Track[] {
    return this.list;
  }

  update(detections: Detection[], frame: Frame): void {
    const free = new Set(detections);
    const pairs = this.list
      .flatMap((track) => detections.map((detection) => ({ track, detection, cost: jump(track, detection) })))
      .filter((pair) => pair.cost <= TRACKING.maxJump)
      // Looks first, then distance: after a fast pan the nearest card is often the neighbour.
      .map((pair) => ({ ...pair, cost: pair.cost + (looksLike(pair.track, pair.detection) ? 0 : 1) }))
      .sort((a, b) => a.cost - b.cost);

    const updated = new Map<number, Track>();
    const taken = new Set<number>();
    for (const { track, detection } of pairs) {
      if (taken.has(track.id) || !free.has(detection)) continue;
      taken.add(track.id);
      free.delete(detection);
      updated.set(track.id, this.follow(track, detection, frame.now));
    }

    // A card that went missing is kept briefly, unless another card is now lying where it was.
    const unseen = this.list.filter(
      (track) =>
        !taken.has(track.id) &&
        frame.now - track.lastSeenAt < TRACKING.keepUnseenMs &&
        detections.every((detection) => jump(track, detection) > TRACKING.maxJump),
    );
    this.list = [...updated.values(), ...unseen, ...[...free].map((d) => this.start(d, frame.now))];
    this.record();
  }

  /** What to show. A card whose picture just changed is hidden at once: no price beats a wrong price. */
  get visible(): Track[] {
    const latest = Math.max(...this.list.map((track) => track.lastSeenAt));
    return this.list.filter(
      (track) => track.strangeFrames === 0 && latest - track.lastSeenAt <= TRACKING.showUnseenMs,
    );
  }

  /** The cards worth reading in this frame, best first. Cards not visible right now are never queued. */
  queue(frame: Frame, limit: number): Track[] {
    const middle = [frame.width / 2, frame.height / 2] as const;
    const reach = Math.hypot(...middle);
    const priority = (track: Track) =>
      Math.log2(track.sharpness + 1) / 8 + 1 - distance(centerOf(track.quad), middle) / reach;
    return [...this.waiting(frame), ...this.unprovenCopies(frame)]
      .filter((track) => track.sharpness >= TRACKING.minSharpness && frame.now >= track.retryAt)
      .sort((a, b) => priority(b) - priority(a))
      .slice(0, limit);
  }

  /** Every visible card without an answer yet, including ones too blurry to read. */
  waiting(frame: Frame): Track[] {
    return this.list.filter(
      (track) =>
        track.verdict.kind === 'undecided' &&
        track.lastSeenAt === frame.now &&
        Math.sqrt(areaOf(track.quad)) >= TRACKING.minCardWidth &&
        isInsideFrame(track.quad, frame.width, frame.height),
    );
  }

  /**
   * A remembered card that shows up next to another one with the same answer. It's either a real second copy or a
   * card that only resembles the first, so it gets read once to find out.
   */
  private unprovenCopies(frame: Frame): Track[] {
    const seen = this.visible.filter((track) => track.lastSeenAt === frame.now);
    return seen.filter(
      (track) =>
        !track.isRead &&
        isSettled(track.verdict) &&
        isInsideFrame(track.quad, frame.width, frame.height) &&
        seen.some((other) => other !== track && isSameAnswer(other.verdict, track.verdict)),
    );
  }

  /** Records what one frame said about a card. Ignored if that card left the view or was replaced meanwhile. */
  addRead(trackId: number, read: Read, signature: Signature, now: number): void {
    const { language, looksLike, candidates } = read;
    this.list = this.list.map((track) => {
      if (track.id !== trackId || track.isRead || isClosed(track.verdict)) return track;
      if (isSettled(track.verdict)) return this.checkCopy(track, cardIdsOf(track.verdict), candidates, now);
      if (looksLike && looksLike !== LANGUAGES[language].script) {
        const languageDoubts = track.languageDoubts + 1;
        const isOther = languageDoubts >= IDENTITY.readsToDoubtLanguage;
        const verdict: Verdict = isOther ? { kind: 'otherLanguage', script: looksLike } : track.verdict;
        return { ...track, verdict, languageDoubts };
      }
      // One frame that fits doesn't undo several that looked like another language.
      if (track.languageDoubts > 1) return { ...track, languageDoubts: track.languageDoubts - 1 };
      if ((candidates[0]?.score ?? 0) < IDENTITY.minScore) {
        const failedReads = track.failedReads + 1;
        const isUnlisted = isPartlyListed(language) && failedReads >= IDENTITY.readsToUnlist;
        const verdict: Verdict = isUnlisted ? { kind: 'unlisted', language } : track.verdict;
        return { ...track, verdict, failedReads, retryAt: now + Math.min(125 * 2 ** failedReads, 4000) };
      }
      const reads = [...track.reads, candidates].slice(-IDENTITY.maxReads);
      const verdict = decideFor(language, reads);
      if (!isSettled(verdict)) {
        // Several looks and still unsure: let other cards go first.
        if (isPartlyListed(language) && reads.length >= IDENTITY.maxReads) {
          return { ...track, reads, verdict: { kind: 'unlisted', language } };
        }
        return { ...track, reads, retryAt: reads.length >= IDENTITY.maxReads ? now + TRACKING.unsureRetryMs : 0 };
      }
      this.memory.remember(verdict, signature);
      return { ...track, reads, verdict, isRead: true, anchor: signature };
    });
  }

  /** The user picked the right printing for a finding. */
  resolve(key: string, cardId: string): void {
    // With several copies the answer is about one of them. The others may be the other version.
    const isLastCopy = this.log.resolve(key, cardId);
    if (!isLastCopy) return;
    this.memory.resolve(key, cardId);
    this.list = this.list.map((track) =>
      isSettled(track.verdict) && keyOf(track.verdict) === key
        ? { ...track, verdict: { kind: 'identified', cardId } }
        : track,
    );
  }

  /** Another language was chosen: whatever has no answer yet is read again from scratch. */
  retryUnsettled(): void {
    this.list = this.list.map((track) =>
      isSettled(track.verdict)
        ? track
        : { ...track, verdict: { kind: 'undecided' }, reads: [], retryAt: 0, failedReads: 0, languageDoubts: 0 },
    );
  }

  reset(): void {
    this.list = [];
    this.memory.clear();
    this.log.clear();
  }

  /**
   * Logs the settled cards of the latest frame. One card tracked twice for a moment must not count as two. Runs after
   * every frame, and once more when a scan ends, for reads that came after the last frame.
   */
  record(): void {
    const latest = Math.max(...this.list.map((track) => track.lastSeenAt));
    const separate: Track[] = [];
    // A card that was read still counts while it slides out of view.
    const present = this.list.filter((track) => track.strangeFrames === 0 || track.isRead);
    for (const track of present) {
      if (!isSettled(track.verdict)) continue;
      const isRepeat = separate.some((other) => {
        const limit = isSameAnswer(other.verdict, track.verdict) ? TRACKING.maxCopyOverlap : TRACKING.maxCardOverlap;
        return coverage(boxOf(other.quad), boxOf(track.quad)) > limit;
      });
      const isUnproven = !track.isRead && separate.some((other) => isSameAnswer(other.verdict, track.verdict));
      if (track.lastSeenAt === latest && !isRepeat && !isUnproven) separate.push(track);
    }
    this.log.add(separate.flatMap((track) => (isSettled(track.verdict) ? track.verdict : [])));
  }

  private checkCopy(track: Track, cardIds: string[], candidates: Candidate[], now: number): Track {
    const [best] = candidates;
    if (!best || best.score < IDENTITY.minScore) return { ...track, retryAt: now + TRACKING.unsureRetryMs };
    if (cardIds.includes(best.cardId)) return { ...track, isRead: true };
    return { ...track, verdict: { kind: 'undecided' }, reads: [candidates], anchor: track.signature, isMemoryWrong: true };
  }

  private start(detection: Detection, now: number): Track {
    const recalled = this.memory.recall(detection.signature);
    return {
      ...detection,
      // A remembered card is held to its stored look. This first glimpse may be a blur that fits several cards.
      anchor: recalled?.view ?? detection.signature,
      id: this.nextId++,
      exactQuad: detection.quad,
      verdict: recalled?.verdict ?? { kind: 'undecided' },
      isRead: false,
      isMemoryWrong: false,
      reads: [],
      lastSeenAt: now,
      retryAt: 0,
      failedReads: 0,
      languageDoubts: 0,
      strangeFrames: 0,
    };
  }

  private follow(track: Track, detection: Detection, now: number): Track {
    const isSame = looksLike(track, detection);
    if (!isSame && track.strangeFrames >= TRACKING.strangeFramesAllowed) return this.start(detection, now);

    const quad = lerpQuad(track.quad, detection.quad, TRACKING.smoothing);
    if (!isSame) return { ...track, quad, exactQuad: detection.quad, lastSeenAt: now, strangeFrames: track.strangeFrames + 1 };

    const next = { ...track, ...detection, quad, exactQuad: detection.quad, lastSeenAt: now, strangeFrames: 0 };
    const recalled = track.isRead || track.isMemoryWrong ? null : this.memory.recall(detection.signature);
    if (!isSettled(next.verdict)) {
      // A clearer look may now match a card seen earlier.
      return recalled ? { ...next, verdict: recalled.verdict, anchor: recalled.view } : next;
    }
    // Now looks like another card we know: the earlier label was a mistake.
    if (recalled && keyOf(recalled.verdict) !== keyOf(next.verdict)) return this.start(detection, now);

    const isClearView =
      detection.sharpness >= TRACKING.minSharpness &&
      similarity(track.anchor, detection.signature) >= TRACKING.memorableSimilarity;
    if (isClearView) this.memory.remember(next.verdict, detection.signature);
    return next;
  }
}

/** Has an answer that isn't a card. */
function isClosed(verdict: Verdict): boolean {
  return verdict.kind === 'unlisted' || verdict.kind === 'otherLanguage';
}

function isSameAnswer(a: Verdict, b: Verdict): boolean {
  return isSettled(a) && isSettled(b) && keyOf(a) === keyOf(b);
}

function looksLike(track: Track, detection: Detection): boolean {
  return similarity(track.anchor, detection.signature) >= TRACKING.sameCardSimilarity;
}

function jump(track: Track, detection: Detection): number {
  const size = Math.sqrt(areaOf(track.quad)) || 1;
  return distance(centerOf(track.quad), centerOf(detection.quad)) / size;
}

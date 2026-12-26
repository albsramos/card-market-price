import { describe, expect, it } from 'vitest';
import type { Quad } from './geometry';
import type { Read } from './identity';
import type { Signature } from './signature';
import { Tracker, type Detection } from './tracker';

const SIZE = { width: 1000, height: 1000 };

/** A distinct unit vector per card, with optional noise pointing elsewhere. */
function look(card: number, noise = 0): Signature {
  const signature = new Float32Array(32);
  signature[card] = Math.sqrt(1 - noise * noise);
  signature[31] = noise;
  return signature;
}

function at(x: number, y: number, card: number, options: Partial<Detection> & { noise?: number } = {}): Detection {
  const quad: Quad = [[x, y], [x + 100, y], [x + 100, y + 140], [x, y + 140]];
  const thumbnail = new Uint8ClampedArray([card]);
  return { quad, thumbnail, sharpness: options.sharpness ?? 100, signature: look(card, options.noise) };
}

const clear = (cardId: string): Read => ({
  language: 'en', looksLike: 'latin',
  candidates: [{ cardId, score: 0.9 }, { cardId: 'other', score: 0.6 }],
});
const close = (a: string, b: string): Read => ({
  language: 'en', looksLike: 'latin',
  candidates: [{ cardId: a, score: 0.9 }, { cardId: b, score: 0.89 }],
});

function scan(tracker: Tracker, detections: Detection[], now: number) {
  const frame = { ...SIZE, now };
  tracker.update(detections, frame);
  return tracker.queue(frame, 10);
}

describe('Tracker', () => {
  it('queues a new card, then never again once identified', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('umbreon'), look(1), 0);

    expect(scan(tracker, [at(120, 105, 1)], 50)).toEqual([]);
    expect(tracker.tracks).toHaveLength(1);
    expect(tracker.tracks[0]).toMatchObject({ id: card!.id, verdict: { cardId: 'umbreon' } });
  });

  it('labels a card at once when the camera comes back to it', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('umbreon'), look(1), 0);
    scan(tracker, [], 5000);
    expect(tracker.tracks).toEqual([]);

    expect(scan(tracker, [at(700, 600, 1, { noise: 0.2 })], 6000)).toEqual([]);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'identified', cardId: 'umbreon' });
  });

  it('queues only the new card when known and unknown cards share the view', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('umbreon'), look(1), 0);

    const queue = scan(tracker, [at(100, 100, 1), at(400, 100, 2)], 50);
    expect(queue.map((track) => track.signature)).toEqual([look(2)]);
  });

  it('drops the old label when the page is flipped and another card sits in the same place', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('umbreon'), look(1), 0);

    scan(tracker, [at(100, 100, 2)], 50);
    expect(tracker.visible).toEqual([]);
    for (const now of [100, 150]) scan(tracker, [at(100, 100, 2)], now);
    expect(tracker.tracks).toHaveLength(1);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'undecided' });
  });

  it('does not let a label slide onto the neighbour through blurry in-between frames', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('gible'), look(1), 0);

    // Each frame looks much like the one before it, but ends on another card.
    for (let step = 1; step <= 10; step++) {
      const angle = (step / 10) * (Math.PI / 2);
      const signature = new Float32Array(32);
      signature[1] = Math.cos(angle);
      signature[2] = Math.sin(angle);
      scan(tracker, [{ ...at(100 + step * 8, 100, 1), signature }], step * 50);
    }
    expect(tracker.tracks.map((track) => track.verdict.kind)).toEqual(['undecided']);
    expect(tracker.memory.recall(look(2))).toBeNull();
  });

  it('corrects a card that a blurry glimpse mistook for another', () => {
    const tracker = new Tracker();
    const [first, second] = scan(tracker, [at(100, 100, 1), at(500, 100, 2)], 0);
    tracker.addRead(first!.id, clear('purugly'), look(1), 0);
    tracker.addRead(second!.id, clear('room'), look(2), 0);
    scan(tracker, [], 5000);

    // Slides back in blurred, looking mostly like card 1, then clears up as card 2.
    const blurred = new Float32Array(32);
    blurred[1] = 0.92;
    blurred[2] = Math.sqrt(1 - 0.92 ** 2);
    scan(tracker, [{ ...at(500, 100, 1), signature: blurred }], 6000);
    for (const now of [6050, 6100, 6150]) scan(tracker, [at(500, 100, 2)], now);
    expect(tracker.visible.map((track) => track.verdict)).toEqual([{ kind: 'identified', cardId: 'room' }]);
    expect(tracker.memory.recall(look(2))?.verdict).toEqual({ kind: 'identified', cardId: 'room' });
  });

  it('reads the central card first and leaves blurry ones waiting', () => {
    const tracker = new Tracker();
    const queue = scan(tracker, [at(20, 20, 1), at(450, 430, 2), at(700, 700, 3, { sharpness: 2 })], 0);
    expect(queue.map((track) => track.signature)).toEqual([look(2), look(1)]);
    expect(tracker.waiting({ ...SIZE, now: 0 })).toHaveLength(3);
  });

  it('forgets queued cards that leave the view', () => {
    const tracker = new Tracker();
    scan(tracker, [at(100, 100, 1)], 0);
    expect(scan(tracker, [], 50)).toEqual([]);
  });

  it('offers a choice when printings stay too close, and remembers the pick', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    for (let i = 0; i < 5; i++) tracker.addRead(card!.id, close('a', 'b'), look(1), i);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'ambiguous', cardIds: ['a', 'b'] });

    scan(tracker, [at(100, 100, 1)], 50);
    tracker.resolve('a|b', 'b');
    expect(tracker.log.findings).toEqual([{ key: 'b', cardIds: ['b'], kind: 'identified', copies: 1 }]);
    scan(tracker, [], 5000);
    scan(tracker, [at(300, 300, 1)], 6000);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'identified', cardId: 'b' });
  });

  it('logs each card once, with the most copies seen together', () => {
    const tracker = new Tracker();
    const [first, second] = scan(tracker, [at(100, 100, 1), at(500, 100, 1)], 0);
    tracker.addRead(first!.id, clear('umbreon'), look(1), 0);
    tracker.addRead(second!.id, clear('umbreon'), look(1), 0);
    for (const now of [50, 100, 150, 200]) scan(tracker, [at(100, 100, 1), at(500, 100, 1)], now);
    scan(tracker, [], 5000);
    scan(tracker, [at(300, 300, 1)], 6000);
    expect(tracker.log.findings).toEqual([{ key: 'umbreon', cardIds: ['umbreon'], kind: 'identified', copies: 2 }]);
  });

  it('reads a remembered lookalike before counting it as a second copy', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('purugly'), look(1), 0);

    // Another card that the quick look can't tell from the first.
    const [lookalike] = scan(tracker, [at(100, 100, 1), at(500, 100, 1, { noise: 0.2 })], 50);
    expect(lookalike).toBeDefined();
    for (const now of [100, 150, 200, 250, 300]) scan(tracker, [at(100, 100, 1), at(500, 100, 1, { noise: 0.2 })], now);
    expect(tracker.log.findings).toEqual([{ key: 'purugly', cardIds: ['purugly'], kind: 'identified', copies: 1 }]);

    tracker.addRead(lookalike!.id, clear('proton'), look(1, 0.2), 300);
    scan(tracker, [at(100, 100, 1), at(500, 100, 1, { noise: 0.2 })], 350);
    tracker.addRead(lookalike!.id, clear('proton'), look(1, 0.2), 350);
    scan(tracker, [at(100, 100, 1), at(500, 100, 1, { noise: 0.2 })], 400);
    expect(tracker.log.findings.map(({ key, copies }) => [key, copies])).toEqual([['purugly', 1], ['proton', 1]]);
  });

  it('does not count one card as two when it is tracked twice for a moment', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, clear('umbreon'), look(1), 0);
    for (const now of [20, 40, 60, 80, 90]) scan(tracker, [at(100, 100, 1), at(110, 200, 1)], now);
    // A fast pan: the old position is still remembered while the card shows up elsewhere.
    scan(tracker, [at(600, 100, 1)], 100);
    expect(tracker.log.findings).toEqual([{ key: 'umbreon', cardIds: ['umbreon'], kind: 'identified', copies: 1 }]);
  });

  it('only suggests Japanese matches, and keeps the one the user picks', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    const read: Read = { language: 'ja', looksLike: 'ja', candidates: [{ cardId: 'ja/a', score: 0.7 }, { cardId: 'ja/b', score: 0.4 }] };
    tracker.addRead(card!.id, read, look(1), 0);
    scan(tracker, [at(100, 100, 1)], 50);
    expect(tracker.log.findings).toEqual([{ key: '?ja/a', cardIds: ['ja/a', 'ja/b'], kind: 'suggested', copies: 1 }]);
    tracker.resolve('?ja/a', 'ja/a');
    scan(tracker, [at(100, 100, 1)], 100);
    expect(tracker.log.findings).toEqual([{ key: 'ja/a', cardIds: ['ja/a'], kind: 'identified', copies: 1 }]);
  });

  it('holds the price back when a card looks like another language, and rereads it after a switch', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    const doubtful: Read = { ...clear('english-twin'), looksLike: 'ja' };
    tracker.addRead(card!.id, doubtful, look(1), 0);
    tracker.addRead(card!.id, doubtful, look(1), 10);
    tracker.addRead(card!.id, { ...clear('english-twin'), looksLike: null }, look(1), 20);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'undecided' });
    tracker.addRead(card!.id, doubtful, look(1), 30);
    tracker.addRead(card!.id, doubtful, look(1), 40);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'otherLanguage', script: 'ja' });
    expect(tracker.log.findings).toEqual([]);
    tracker.retryUnsettled();
    expect(scan(tracker, [at(100, 100, 1)], 50)).toHaveLength(1);
  });

  it('says a Japanese card is not listed instead of guessing', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    const noMatch: Read = { language: 'ja', looksLike: 'ja', candidates: [{ cardId: 'ja/x', score: 0.2 }] };
    for (const now of [0, 1000, 2000]) tracker.addRead(card!.id, noMatch, look(1), now);
    expect(tracker.tracks[0]!.verdict).toEqual({ kind: 'unlisted', language: 'ja' });
    expect(scan(tracker, [at(100, 100, 1)], 9000)).toEqual([]);
    expect(tracker.log.findings).toEqual([]);
  });

  it('backs off from a card it cannot read', () => {
    const tracker = new Tracker();
    const [card] = scan(tracker, [at(100, 100, 1)], 0);
    tracker.addRead(card!.id, { language: 'en', looksLike: 'latin', candidates: [{ cardId: 'a', score: 0.2 }] }, look(1), 0);
    expect(scan(tracker, [at(100, 100, 1)], 50)).toEqual([]);
    expect(scan(tracker, [at(100, 100, 1)], 600)).toHaveLength(1);
  });

  describe('twins: a holo and its plain version', () => {
    const vileplume: Read = {
      language: 'en', looksLike: 'latin',
      candidates: [{ cardId: 'base2-31', score: 0.7, twinIds: ['base2-15'] }, { cardId: 'other', score: 0.2 }],
    };
    const unsure = 'base2-15|base2-31';
    const lines = (tracker: Tracker) => tracker.log.findings.map(({ key, copies }) => [key, copies]);

    it('tells copies apart by their number and only asks about the rest', () => {
      const tracker = new Tracker();
      const page = [at(100, 100, 1), at(400, 100, 1), at(700, 100, 1)];
      const cards = scan(tracker, page, 0);
      for (const card of cards) tracker.addRead(card.id, vileplume, look(1), 0);
      scan(tracker, page, 50);
      scan(tracker, page, 100);
      expect(lines(tracker)).toEqual([[unsure, 3]]);

      tracker.addNumberRead(cards[0]!.id, { 'base2-31': -9, 'base2-15': -0.1 }, 100);
      tracker.addNumberRead(cards[0]!.id, { 'base2-31': -8, 'base2-15': -0.1 }, 150);
      tracker.addNumberRead(cards[1]!.id, { 'base2-31': -0.1, 'base2-15': -9 }, 100);
      tracker.addNumberRead(cards[1]!.id, { 'base2-31': -0.1, 'base2-15': -8 }, 150);
      scan(tracker, page, 200);
      expect(lines(tracker)).toEqual([['base2-15', 1], ['base2-31', 1], [unsure, 1]]);

      tracker.resolve(unsure, 'base2-15');
      expect(lines(tracker)).toEqual([['base2-15', 2], ['base2-31', 1]]);
      tracker.log.remove('base2-31');
      expect(lines(tracker)).toEqual([['base2-15', 2]]);
    });

    it('needs more than one vague look, a repeated picture, or a glare', () => {
      const tracker = new Tracker();
      const [card] = scan(tracker, [at(100, 100, 1)], 0);
      tracker.addRead(card!.id, vileplume, look(1), 0);
      tracker.addNumberRead(card!.id, { 'base2-31': -9, 'base2-15': -0.1 }, 0);
      tracker.addNumberRead(card!.id, { 'base2-31': -9, 'base2-15': -0.1 }, 10);
      tracker.addNumberRead(card!.id, { 'base2-31': -30, 'base2-15': -20 }, 20);
      expect(tracker.tracks[0]!.verdict.kind).toBe('ambiguous');
    });

    it('keeps the sharpest view of a card, for both twins', () => {
      const tracker = new Tracker();
      const [card] = scan(tracker, [at(100, 100, 1, { sharpness: 50 })], 0);
      expect(tracker.bestViews.size).toBe(0);
      tracker.addRead(card!.id, vileplume, look(1), 0);
      scan(tracker, [at(100, 100, 1, { sharpness: 90 })], 50);
      scan(tracker, [at(100, 100, 1, { sharpness: 20 })], 100);
      expect([...tracker.bestViews].map(([id, { sharpness }]) => [id, sharpness])).toEqual([['base2-31', 90], ['base2-15', 90]]);
    });

    it('takes one very clear look, so a photo can settle it too', () => {
      const tracker = new Tracker();
      const [card] = scan(tracker, [at(100, 100, 1)], 0);
      tracker.addRead(card!.id, vileplume, look(1), 0);
      tracker.addNumberRead(card!.id, { 'base2-31': -15, 'base2-15': -0.1 }, 0);
      expect(tracker.tracks[0]!.verdict).toMatchObject({ kind: 'identified', cardId: 'base2-15' });
    });

    it('reads the number again on the next card that looks the same', () => {
      const tracker = new Tracker();
      const [first] = scan(tracker, [at(100, 100, 1)], 0);
      tracker.addRead(first!.id, vileplume, look(1), 0);
      tracker.addNumberRead(first!.id, { 'base2-31': -9, 'base2-15': -0.1 }, 0);
      tracker.addNumberRead(first!.id, { 'base2-31': -8, 'base2-15': -0.1 }, 10);
      expect(tracker.tracks[0]!.verdict).toMatchObject({ kind: 'identified', cardId: 'base2-15' });
      for (const now of [50, 100]) expect(scan(tracker, [at(100, 100, 1)], now)).toEqual([]);

      scan(tracker, [], 5000);
      const [second] = scan(tracker, [at(300, 300, 1)], 6000);
      expect(second!.verdict).toMatchObject({ kind: 'ambiguous', cardIds: ['base2-15', 'base2-31'] });
      tracker.addRead(second!.id, vileplume, look(1), 6000);
      tracker.addNumberRead(second!.id, { 'base2-15': -9, 'base2-31': -0.1 }, 6000);
      tracker.addNumberRead(second!.id, { 'base2-15': -8, 'base2-31': -0.1 }, 6010);
      scan(tracker, [at(300, 300, 1)], 6050);
      expect(tracker.tracks[0]!.verdict).toMatchObject({ kind: 'identified', cardId: 'base2-31' });
    });
  });
});

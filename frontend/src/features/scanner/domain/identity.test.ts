import { describe, expect, it } from 'vitest';
import { decide } from './identity';

const holo = { cardId: 'base2-15', twinIds: ['base2-31'] };
const plain = { cardId: 'base2-31', twinIds: ['base2-15'] };

describe('decide', () => {
  it('asks which twin it is, however far one leads', () => {
    const verdict = decide([[{ ...plain, score: 0.68 }, { ...holo, score: 0.47 }, { cardId: 'x', score: 0.2 }]]);
    expect(verdict).toEqual({ kind: 'ambiguous', cardIds: ['base2-31', 'base2-15'], areTwins: true });
  });

  it('settles on the picture when only its twin is close', () => {
    const verdict = decide([[{ ...plain, score: 0.38 }, { ...holo, score: 0.35 }, { cardId: 'x', score: 0.21 }]]);
    expect(verdict.kind).toBe('ambiguous');
  });

  it('is certain about a card without a twin', () => {
    const verdict = decide([[{ cardId: 'a', score: 0.5 }, { cardId: 'b', score: 0.2 }]]);
    expect(verdict).toEqual({ kind: 'identified', cardId: 'a' });
  });
});

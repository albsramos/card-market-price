import { describe, expect, it } from 'vitest';
import { shardOf } from './snapshot';

describe('shardOf', () => {
  it('agrees with tools/build_snapshot.py', () => {
    expect(['swsh7-215', 'ja/SV4a-360', 'zh-tw/SV8a-223'].map(shardOf)).toEqual([25, 4, 1]);
  });
});

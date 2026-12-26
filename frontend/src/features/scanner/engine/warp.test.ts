import { describe, expect, it } from 'vitest';
import type { Quad } from '../domain/geometry';
import { sharpnessOf, warpCard } from './warp';

/** Red grows with x and green with y, so every sampled pixel says where it came from. */
function gradient(size: number): ImageData {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) data.set([x, y, 0, 255], (y * size + x) * 4);
  return { data, width: size, height: size, colorSpace: 'srgb' } as ImageData;
}

describe('warpCard', () => {
  it('maps the corners of a tilted card to the corners of the flat one', () => {
    const quad: Quad = [[40, 20], [160, 50], [180, 200], [20, 180]];
    const flat = warpCard(gradient(220), quad, 60, 84);
    const pixel = (x: number, y: number) => [...flat.slice((y * 60 + x) * 4, (y * 60 + x) * 4 + 2)];
    const isNear = (actual: number[], [x, y]: readonly [number, number]) =>
      Math.abs(actual[0]! - x) < 4 && Math.abs(actual[1]! - y) < 4;
    expect(isNear(pixel(0, 0), quad[0])).toBe(true);
    expect(isNear(pixel(59, 0), quad[1])).toBe(true);
    expect(isNear(pixel(59, 83), quad[2])).toBe(true);
    expect(isNear(pixel(0, 83), quad[3])).toBe(true);
  });
});

describe('sharpnessOf', () => {
  it('scores hard edges above a smooth picture', () => {
    const edges = new Uint8ClampedArray(16 * 16 * 4).map((_, i) => ((i >> 3) % 2 ? 255 : 0));
    const smooth = new Uint8ClampedArray(16 * 16 * 4).fill(128);
    expect(sharpnessOf(edges, 16, 16)).toBeGreaterThan(sharpnessOf(smooth, 16, 16) + 100);
  });
});

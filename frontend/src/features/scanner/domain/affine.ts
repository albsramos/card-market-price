import type { Point, Quad } from './geometry';

/** x' = a·x + c·y + e and y' = b·x + d·y + f, in the order CSS `matrix()` takes them. */
export type Affine = readonly [a: number, b: number, c: number, d: number, e: number, f: number];

export const STILL: Affine = [1, 0, 0, 1, 0, 0];

/** One movement after another. */
export function andThen(first: Affine, next: Affine): Affine {
  const [a, b, c, d, e, f] = first;
  const [p, q, r, s, t, u] = next;
  return [p * a + r * b, q * a + s * b, p * c + r * d, q * c + s * d, p * e + r * f + t, q * e + s * f + u];
}

export function invert([a, b, c, d, e, f]: Affine): Affine {
  const det = a * d - b * c;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

export function moveQuad(quad: Quad, [a, b, c, d, e, f]: Affine): Quad {
  const move = ([x, y]: Point): Point => [a * x + c * y + e, b * x + d * y + f];
  return [move(quad[0]), move(quad[1]), move(quad[2]), move(quad[3])];
}

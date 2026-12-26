import type { Quad } from '../domain/geometry';

export type Region = { left: number; top: number; width: number; height: number };

/**
 * Flattens a card: samples the quad as a straight width×height picture, or only a region of it. Each output pixel averages a small grid of
 * source pixels, so shrinking a sharp card doesn't add noise that would change its fingerprint.
 */
export function warpCard(
  source: ImageData,
  quad: Quad,
  width: number,
  height: number,
  region: Region = { left: 0, top: 0, width, height },
): Uint8ClampedArray {
  const [a, b, c, d, e, f, g, h] = homography(quad, width, height);
  const out = new Uint8ClampedArray(region.width * region.height * 4);
  const spanX = Math.hypot(quad[1][0] - quad[0][0], quad[1][1] - quad[0][1]) / width;
  const spanY = Math.hypot(quad[3][0] - quad[0][0], quad[3][1] - quad[0][1]) / height;
  const steps = Math.min(4, Math.max(1, Math.round(Math.max(spanX, spanY))));
  const weight = 1 / (steps * steps);
  const { data, width: sw, height: sh } = source;

  for (let y = 0; y < region.height; y++) {
    for (let x = 0; x < region.width; x++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      for (let j = 0; j < steps; j++) {
        for (let i = 0; i < steps; i++) {
          const u = region.left + x + (i + 0.5) / steps;
          const v = region.top + y + (j + 0.5) / steps;
          const w = g * u + h * v + 1;
          const sx = Math.min(sw - 1.001, Math.max(0, (a * u + b * v + c) / w - 0.5));
          const sy = Math.min(sh - 1.001, Math.max(0, (d * u + e * v + f) / w - 0.5));
          const x0 = sx | 0;
          const y0 = sy | 0;
          const fx = sx - x0;
          const fy = sy - y0;
          const at = (y0 * sw + x0) * 4;
          const below = at + sw * 4;
          const w00 = (1 - fx) * (1 - fy);
          const w10 = fx * (1 - fy);
          const w01 = (1 - fx) * fy;
          const w11 = fx * fy;
          red += data[at]! * w00 + data[at + 4]! * w10 + data[below]! * w01 + data[below + 4]! * w11;
          green += data[at + 1]! * w00 + data[at + 5]! * w10 + data[below + 1]! * w01 + data[below + 5]! * w11;
          blue += data[at + 2]! * w00 + data[at + 6]! * w10 + data[below + 2]! * w01 + data[below + 6]! * w11;
        }
      }
      const o = (y * region.width + x) * 4;
      out[o] = red * weight;
      out[o + 1] = green * weight;
      out[o + 2] = blue * weight;
      out[o + 3] = 255;
    }
  }
  return out;
}

/** Maps the flat rectangle onto the quad (closed form for a unit square, scaled). */
function homography([p0, p1, p2, p3]: Quad, width: number, height: number) {
  const dx1 = p1[0] - p2[0];
  const dx2 = p3[0] - p2[0];
  const dx3 = p0[0] - p1[0] + p2[0] - p3[0];
  const dy1 = p1[1] - p2[1];
  const dy2 = p3[1] - p2[1];
  const dy3 = p0[1] - p1[1] + p2[1] - p3[1];
  const det = dx1 * dy2 - dx2 * dy1 || 1e-9;
  const g = (dx3 * dy2 - dx2 * dy3) / det;
  const h = (dx1 * dy3 - dx3 * dy1) / det;
  return [
    (p1[0] - p0[0] + g * p1[0]) / width,
    (p3[0] - p0[0] + h * p3[0]) / height,
    p0[0],
    (p1[1] - p0[1] + g * p1[1]) / width,
    (p3[1] - p0[1] + h * p3[1]) / height,
    p0[1],
    g / width,
    h / height,
  ] as const;
}

/** Variance of the Laplacian over a flattened card: low when blurred. */
export function sharpnessOf(rgba: Uint8ClampedArray, width: number, height: number): number {
  const luma = new Float32Array(width * height);
  for (let i = 0; i < luma.length; i++) {
    luma[i] = 0.299 * rgba[i * 4]! + 0.587 * rgba[i * 4 + 1]! + 0.114 * rgba[i * 4 + 2]!;
  }
  let sum = 0;
  let squares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y++) {
    for (let x = 1; x < width - 1; x++) {
      const i = y * width + x;
      const value = 4 * luma[i]! - luma[i - 1]! - luma[i + 1]! - luma[i - width]! - luma[i + width]!;
      sum += value;
      squares += value * value;
      count++;
    }
  }
  return squares / count - (sum / count) ** 2;
}

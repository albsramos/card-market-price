import { andThen, invert, STILL, type Affine } from '../domain/affine';

/** Brightness, 0 to 255, row by row. */
export type GreyPicture = { data: Float32Array; width: number; height: number };

const LEVELS = 3;
const MAX_STEPS = 8;
/** Movement in pixels that is too small to matter. */
const SETTLED = 0.02;
/** Differences in brightness beyond this are mostly glare or things that moved by themselves, so they count less. */
const TRUSTED_DIFFERENCE = 12;
/** Growing or shrinking more than this between two frames means the pictures don't match. */
const MAX_GROWTH = 1.4;

/** The picture and ever smaller versions of it, largest first. */
export function pyramidOf(picture: GreyPicture): GreyPicture[] {
  const pyramid = [picture];
  while (pyramid.length < LEVELS) pyramid.push(halve(pyramid.at(-1)!));
  return pyramid;
}

/**
 * How the whole view moved between two frames, in pixels of the largest pictures: Lucas-Kanade alignment of an affine
 * warp, from the smallest pictures to the largest. Null if they don't match.
 */
export function alignPictures(before: GreyPicture[], after: GreyPicture[]): Affine | null {
  let motion = STILL;
  for (let level = LEVELS - 1; level >= 0; level--) {
    const scale = 2 ** level;
    // The smallest pictures have few pixels, so all of them are used.
    const spacing = level === LEVELS - 1 ? 1 : 2;
    const found = refine(before[level]!, after[level]!, rescale(motion, 1 / scale), spacing);
    if (!found) return null;
    motion = rescale(found, scale);
  }
  const growth = motion[0] * motion[3] - motion[1] * motion[2];
  return growth > 1 / MAX_GROWTH && growth < MAX_GROWTH ? motion : null;
}

const rescale = ([a, b, c, d, e, f]: Affine, scale: number): Affine => [a, b, c, d, e * scale, f * scale];

function refine(before: GreyPicture, after: GreyPicture, start: Affine, spacing: number): Affine | null {
  const { width, height, data } = before;
  const size = Math.ceil(width / spacing) * Math.ceil(height / spacing);
  // Positions are centred and divided by the width, so all six unknowns are pixels.
  const toUnit: Affine = [1 / width, 0, 0, 1 / width, -0.5, (-0.5 * height) / width];
  const points = new Int32Array(size);
  const differences = new Float32Array(size);
  let motion = start;

  for (let step = 0; step < MAX_STEPS; step++) {
    const [a, b, c, d, e, f] = motion;
    let count = 0;
    let sum = 0;
    for (let y = 1; y < height - 1; y += spacing) {
      for (let x = 1; x < width - 1; x += spacing) {
        const u = a * x + c * y + e;
        const v = b * x + d * y + f;
        if (!(u >= 0 && v >= 0 && u < width - 1 && v < height - 1)) continue;
        const at = (v | 0) * width + (u | 0);
        const fu = u - (u | 0);
        const fv = v - (v | 0);
        const top = after.data[at]! * (1 - fu) + after.data[at + 1]! * fu;
        const bottom = after.data[at + width]! * (1 - fu) + after.data[at + width + 1]! * fu;
        const difference = top * (1 - fv) + bottom * fv - data[y * width + x]!;
        points[count] = y * width + x;
        differences[count++] = difference;
        sum += difference;
      }
    }
    if (count < size / 4) return null;

    // The camera adjusts its exposure, so an overall change in brightness is no movement.
    const exposure = sum / count;
    const normal = new Float64Array(36);
    const right = new Float64Array(6);
    const slopes = new Float64Array(6);
    for (let i = 0; i < count; i++) {
      const at = points[i]!;
      const difference = differences[i]! - exposure;
      const weight = 1 / (1 + (difference / TRUSTED_DIFFERENCE) ** 2);
      const slopeX = (data[at + 1]! - data[at - 1]!) / 2;
      const slopeY = (data[at + width]! - data[at - width]!) / 2;
      const x = (at % width) * toUnit[0] + toUnit[4];
      const y = ((at / width) | 0) * toUnit[3] + toUnit[5];
      slopes[0] = slopeX * x;
      slopes[1] = slopeX * y;
      slopes[2] = slopeX;
      slopes[3] = slopeY * x;
      slopes[4] = slopeY * y;
      slopes[5] = slopeY;
      for (let row = 0; row < 6; row++) {
        const weighted = slopes[row]! * weight;
        right[row]! += weighted * difference;
        for (let column = 0; column <= row; column++) normal[row * 6 + column]! += weighted * slopes[column]!;
      }
    }
    // Keeps a plain wall, which says nothing about movement, from giving wild answers.
    for (let i = 0; i < 6; i++) normal[i * 7]! += count * 1e-2;
    const s = solve(normal, right);
    // The step in pixel positions. It moves the picture before, so it is undone ahead of the motion so far.
    const change: Affine = [
      1 + s[0]! / width, s[3]! / width, s[1]! / width, 1 + s[4]! / width,
      s[0]! * toUnit[4] + s[1]! * toUnit[5] + s[2]!, s[3]! * toUnit[4] + s[4]! * toUnit[5] + s[5]!,
    ];
    motion = andThen(invert(change), motion);
    if (Math.max(...s.map(Math.abs)) < SETTLED) break;
  }
  return motion.every(Number.isFinite) ? motion : null;
}

/** Solves a symmetric 6×6 system from its lower half (Cholesky). */
function solve(matrix: Float64Array, right: Float64Array): Float64Array {
  for (let row = 0; row < 6; row++) {
    for (let column = 0; column <= row; column++) {
      let value = matrix[row * 6 + column]!;
      for (let k = 0; k < column; k++) value -= matrix[row * 6 + k]! * matrix[column * 6 + k]!;
      matrix[row * 6 + column] = row === column ? Math.sqrt(value) : value / matrix[column * 7]!;
    }
  }
  const out = Float64Array.from(right);
  for (let row = 0; row < 6; row++) {
    for (let k = 0; k < row; k++) out[row]! -= matrix[row * 6 + k]! * out[k]!;
    out[row]! /= matrix[row * 7]!;
  }
  for (let row = 5; row >= 0; row--) {
    for (let k = row + 1; k < 6; k++) out[row]! -= matrix[k * 6 + row]! * out[k]!;
    out[row]! /= matrix[row * 7]!;
  }
  return out;
}

function halve({ data, width: fullWidth, height: fullHeight }: GreyPicture): GreyPicture {
  const width = fullWidth >> 1;
  const height = fullHeight >> 1;
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const at = y * 2 * fullWidth + x * 2;
      out[y * width + x] = (data[at]! + data[at + 1]! + data[at + fullWidth]! + data[at + fullWidth + 1]!) / 4;
    }
  }
  return { data: out, width, height };
}

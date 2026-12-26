import { boxOf, type Box, type Quad } from '../domain/geometry';

const MIN_CONFIDENCE = 0.3;
const MAX_OVERLAP = 0.45;
const FIRST_CORNER_ROW = 5;

/**
 * Reads YOLOv8-pose output (rows: x, y, w, h, confidence, then x, y, visibility per corner) and keeps the best
 * box for each card. Coordinates are divided by `scale` to get back to frame pixels.
 */
export function decodePoses(data: Float32Array, columns: number, scale: number): Quad[] {
  const found: { quad: Quad; box: Box; confidence: number }[] = [];
  for (let i = 0; i < columns; i++) {
    const confidence = data[4 * columns + i]!;
    if (confidence < MIN_CONFIDENCE) continue;
    const corner = (n: number) =>
      [
        data[(FIRST_CORNER_ROW + n * 3) * columns + i]! / scale,
        data[(FIRST_CORNER_ROW + n * 3 + 1) * columns + i]! / scale,
      ] as const;
    const quad: Quad = [corner(0), corner(1), corner(2), corner(3)];
    found.push({ quad, box: boxOf(quad), confidence });
  }
  found.sort((a, b) => b.confidence - a.confidence);
  const kept: typeof found = [];
  for (const candidate of found) {
    if (kept.every((other) => overlap(other.box, candidate.box) < MAX_OVERLAP)) kept.push(candidate);
  }
  return kept.map(({ quad }) => quad);
}

function overlap(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const shared = width * height;
  const size = (box: Box) => (box.right - box.left) * (box.bottom - box.top);
  return shared / (size(a) + size(b) - shared);
}

export type Point = readonly [x: number, y: number];

/** Card corners in frame pixels, clockwise from the card's top left. */
export type Quad = readonly [tl: Point, tr: Point, br: Point, bl: Point];

export type Box = { left: number; top: number; right: number; bottom: number };

export function boxOf(quad: Quad): Box {
  const xs = quad.map((p) => p[0]);
  const ys = quad.map((p) => p[1]);
  return { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}

export function centerOf(quad: Quad): Point {
  return [
    quad.reduce((sum, p) => sum + p[0], 0) / 4,
    quad.reduce((sum, p) => sum + p[1], 0) / 4,
  ];
}

export function areaOf(quad: Quad): number {
  let twice = 0;
  for (let i = 0; i < 4; i++) {
    const [ax, ay] = quad[i]!;
    const [bx, by] = quad[(i + 1) % 4]!;
    twice += ax * by - bx * ay;
  }
  return Math.abs(twice) / 2;
}

/** How much of the smaller box the two share: 0 when apart, 1 when one covers the other. */
export function coverage(a: Box, b: Box): number {
  const width = Math.min(a.right, b.right) - Math.max(a.left, b.left);
  const height = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (width <= 0 || height <= 0) return 0;
  const size = (box: Box) => (box.right - box.left) * (box.bottom - box.top);
  return (width * height) / Math.min(size(a), size(b));
}

export function distance(a: Point, b: Point): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1]);
}

export function lerpQuad(from: Quad, to: Quad, amount: number): Quad {
  const mix = (i: number): Point => [
    from[i]![0] + (to[i]![0] - from[i]![0]) * amount,
    from[i]![1] + (to[i]![1] - from[i]![1]) * amount,
  ];
  return [mix(0), mix(1), mix(2), mix(3)];
}

export function isInsideFrame(quad: Quad, width: number, height: number, margin = 2): boolean {
  return quad.every(
    ([x, y]) => x >= margin && y >= margin && x <= width - margin && y <= height - margin,
  );
}

import type { Point, Quad } from './geometry';

/** Shares of the card's width. The marks sit just outside the card. */
const ARM = 0.2;
const RADIUS = 0.08;
const MARGIN = 0.02;
const CARD_RATIO = 63 / 88;

/** SVG path for a rounded bracket around each corner of a card, tilted the way the card is. */
export function cornerMarks(quad: Quad): string {
  // Bilinear, so points a little outside the card work too.
  const at = (across: number, down: number): Point => {
    const mix = (axis: 0 | 1) =>
      (quad[0][axis] * (1 - across) + quad[1][axis] * across) * (1 - down) +
      (quad[3][axis] * (1 - across) + quad[2][axis] * across) * down;
    return [mix(0), mix(1)];
  };
  const corners = [[0, 0], [1, 0], [1, 1], [0, 1]] as const;
  return corners
    .map(([right, bottom]) => {
      const across = (share: number) => (right ? 1 + MARGIN - share : share - MARGIN);
      const down = (share: number) => (bottom ? 1 + (MARGIN - share) * CARD_RATIO : (share - MARGIN) * CARD_RATIO);
      const text = (x: number, y: number) => at(across(x), down(y)).map((value) => value.toFixed(1)).join(' ');
      return `M${text(ARM, 0)}L${text(RADIUS, 0)}Q${text(0, 0)} ${text(0, RADIUS)}L${text(0, ARM)}`;
    })
    .join('');
}

const GAP = 12;
const CARD_RATIO = 337 / 245;
/** Share of the screen height the wall covers before it fades into the text. */
const COVERED_HEIGHT = 0.75;
/** Extra room for the corners that the tilt pulls into view. */
const TILT = Math.sin((8 * Math.PI) / 180);

export function subscribeToResize(onChange: () => void) {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
}

/** "columns rows cardWidth" for this screen. A string, so React only re-renders when the numbers change. */
export function measureWall(): string {
  const { innerWidth: width, innerHeight: height } = window;
  const cardWidth = Math.round(Math.min(180, Math.max(110, width * 0.34)));
  const covered = height * COVERED_HEIGHT;
  const columns = Math.ceil((width + covered * TILT) / (cardWidth + GAP));
  // One row more than fits, so a card can change its picture while it is out of sight.
  const rows = Math.ceil((covered + width * TILT) / (cardWidth * CARD_RATIO + GAP)) + 1;
  return `${columns} ${rows} ${cardWidth}`;
}

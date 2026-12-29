/** Where the landing page's cards are: scattered in space, and in their board's columns. */
export type Point = { x: number; y: number; z: number };
export type HeroCard = { column: number; scattered: Point; board: Point; phase: number };

const COLUMN_GAP = 4.2;
const ROW_GAP = 1.5;

/** A repeatable "random" sequence, so that the scene is the same on every visit. */
function sequence(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
}

export function heroLayout(count: number, columns: number): HeroCard[] {
  const random = sequence(7);
  const rows = Math.ceil(count / columns);

  return Array.from({ length: count }, (_, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    return {
      column,
      // Away from the middle, where the headline is.
      scattered: {
        x: (random() < 0.5 ? -1 : 1) * (4 + random() * 14),
        y: (random() - 0.5) * 18,
        z: -12 + random() * 14,
      },
      board: {
        x: (column - (columns - 1) / 2) * COLUMN_GAP,
        y: ((rows - 1) / 2 - row) * ROW_GAP,
        z: 0,
      },
      phase: random() * Math.PI * 2,
    };
  });
}

/** 0 while scattered, 1 once the board is formed: at 60% of the hero's height scrolled. */
export function settle(scrolled: number, height: number) {
  if (height <= 0) return 0;
  return Math.min(1, Math.max(0, scrolled / (height * 0.6)));
}

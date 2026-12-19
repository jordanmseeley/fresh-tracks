import type { Terrain } from './terrain';

/** One point on a crest line, in ground coordinates plus elevation. */
export interface CrestPoint {
  x: number;
  z: number;
  h: number;
}

/** A crest line: points in order along the ridge. */
export type Crest = CrestPoint[];

/** Crest cells need a curvature at least this convex (height units per cell squared). */
const MIN_CONVEX = 0.0016;
/** And must stand at least this high, so the flat valley floor has none. */
const MIN_HEIGHT = 0.2;
/** Lines shorter than this many points are dropped as noise. */
const MIN_POINTS = 6;

/**
 * Finds ridge crests as polylines. A cell is on a crest when it is a local maximum across
 * the slope (along the direction of strongest convex curvature) and that curvature is
 * strong. Crest cells are then chained into lines through their 8-neighbours. Pure and
 * deterministic: scanning order alone decides how lines are chained.
 */
export function findCrests(t: Terrain): Crest[] {
  const { cols, rows, heights } = t;
  const at = (i: number, j: number) => heights[j * cols + i]!;
  const isCrest = new Uint8Array(cols * rows);
  for (let j = 2; j < rows - 2; j++) {
    for (let i = 2; i < cols - 2; i++) {
      const c = at(i, j);
      if (c < MIN_HEIGHT) continue;
      // Second differences along four axes; the most convex one is "across the ridge".
      const axes: [number, number][] = [[1, 0], [0, 1], [1, 1], [1, -1]];
      let best = 0;
      let bi = 0;
      for (let a = 0; a < 4; a++) {
        const [di, dj] = axes[a]!;
        const second = at(i - di, j - dj) + at(i + di, j + dj) - 2 * c;
        const norm = di && dj ? 0.5 : 1;
        const convex = -second * norm;
        if (convex > best) {
          best = convex;
          bi = a;
        }
      }
      if (best < MIN_CONVEX) continue;
      const [di, dj] = axes[bi]!;
      if (c >= at(i - di, j - dj) && c > at(i + di, j + dj)) isCrest[j * cols + i] = 1;
    }
  }

  const used = new Uint8Array(cols * rows);
  const crests: Crest[] = [];
  const point = (k: number): CrestPoint => {
    const i = k % cols;
    const j = (k - i) / cols;
    return { x: i / (cols - 1), z: j / (rows - 1), h: heights[k]! };
  };
  /** The unused crest neighbour of cell k that is nearest straight on, or -1. */
  const next = (k: number): number => {
    const i = k % cols;
    const j = (k - i) / cols;
    for (const [di, dj] of [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const n = (j + dj) * cols + i + di;
      if (isCrest[n] && !used[n]) return n;
    }
    return -1;
  };
  for (let start = 0; start < cols * rows; start++) {
    if (!isCrest[start] || used[start]) continue;
    // Walk one way from the start, then the other, and join the two halves.
    used[start] = 1;
    const fwd: number[] = [];
    for (let k = next(start); k >= 0; k = next(k)) {
      used[k] = 1;
      fwd.push(k);
    }
    const back: number[] = [];
    for (let k = next(start); k >= 0; k = next(k)) {
      used[k] = 1;
      back.push(k);
    }
    const line = [...back.reverse(), start, ...fwd];
    if (line.length >= MIN_POINTS) crests.push(line.map(point));
  }
  return crests;
}

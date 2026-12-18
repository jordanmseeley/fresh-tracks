/**
 * The mountain model: pure data, no DOM, no canvas. The renderer paints whatever
 * this describes, so a different painter (an AI image model, say) can replace the
 * renderer later without touching generation, naming or share links.
 *
 * Milestone 1 grows this type: terrain, peaks, runs, lifts, village, names.
 */
import { createRng } from './rng';
import { generateTerrain, type Peak, type Terrain } from './terrain';

export type { Peak, Terrain } from './terrain';

export interface Mountain {
  seed: string;
  /** Row-major heightfield; x left to right, z front to back, h in [0, 1]. */
  terrain: Terrain;
  /** 2–3 summits, tallest first. */
  peaks: Peak[];
  /** Elevation above which trees stop. */
  treeLine: number;
  /** Elevation above which the snowfields start. */
  snowLine: number;
  /** A gentle, nearly flat area near the front for the village and lift bottoms. */
  base: { x: number; z: number };
}

export function generateMountain(seed: string): Mountain {
  const { terrain, peaks, base } = generateTerrain(seed);
  const rng = createRng(`${seed}:lines`);
  const treeLine = 0.4 + rng() * 0.1;
  const snowLine = treeLine + 0.18 + rng() * 0.07;
  return { seed, terrain, peaks, treeLine, snowLine, base };
}

/** Elevation at ground position (x, z), bilinearly sampled and clamped to the map. */
export function heightAt(m: Mountain, x: number, z: number): number {
  const { cols, rows, heights } = m.terrain;
  const fx = Math.min(1, Math.max(0, x)) * (cols - 1);
  const fz = Math.min(1, Math.max(0, z)) * (rows - 1);
  const i = Math.min(cols - 2, Math.floor(fx));
  const j = Math.min(rows - 2, Math.floor(fz));
  const tx = fx - i;
  const tz = fz - j;
  const at = (c: number, r: number) => heights[r * cols + c]!;
  const front = at(i, j) * (1 - tx) + at(i + 1, j) * tx;
  const back = at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx;
  return front * (1 - tz) + back * tz;
}

/**
 * The mountain model: pure data, no DOM, no canvas. The renderer paints whatever
 * this describes, so a different painter (an AI image model, say) can replace the
 * renderer later without touching generation, naming or share links.
 *
 * Milestone 1 grows this type: terrain, peaks, runs, lifts, village, names.
 */
import { valueNoise, fbm } from './noise';
import { createRng } from './rng';
import { findCrests, type Crest } from './crests';
import { generateTerrain, type Peak, type Terrain } from './terrain';

export type { Peak, Terrain } from './terrain';
export type { Crest, CrestPoint } from './crests';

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
  /** Salt for the ragged tree line; use `treeLineAt`. */
  raggedSalt: number;
  /** A gentle, nearly flat area near the front for the village and lift bottoms. */
  base: { x: number; z: number };
  /** Ridge crest lines, for the painter's light/shadow edge along each ridge. */
  crests: Crest[];
}

export function generateMountain(seed: string): Mountain {
  const { terrain, peaks, base } = generateTerrain(seed);
  const rng = createRng(`${seed}:lines`);
  // A low tree line, with snow starting soon above it.
  const treeLine = 0.27 + rng() * 0.07;
  const snowLine = treeLine + 0.06 + rng() * 0.05;
  const raggedSalt = Math.floor(rng() * 0x7fffffff);
  return { seed, terrain, peaks, treeLine, snowLine, raggedSalt, base, crests: findCrests(terrain) };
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

/**
 * The tree line at ground position (x, z): the nominal line pushed up and down by
 * noise, so it is ragged and trees climb the gullies and stop short on the ribs.
 */
export function treeLineAt(m: Mountain, x: number, z: number): number {
  const coarse = fbm(x * 7, z * 5, m.raggedSalt, 3) - 0.5;
  // Stretched along z, so the forest climbs the ridges in long fingers.
  const fingers = fbm(x * 26, z * 4, m.raggedSalt + 3, 2) - 0.5;
  const fine = valueNoise(x * 16, z * 11, m.raggedSalt + 5) - 0.5;
  return m.treeLine + 0.07 * coarse + 0.12 * fingers + 0.015 * fine;
}

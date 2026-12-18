import { heightAt, treeLineAt, type Mountain } from '../model/mountain';
import { valueNoise } from '../model/noise';
import { createRng } from '../model/rng';
import { depthScale } from './projection';
import { smoothstep } from './palette';

export interface Tree {
  x: number;
  z: number;
  h: number;
  /** Height in map units, already scaled for depth. */
  size: number;
  /** 0..1, picks the tone. */
  tone: number;
}

/** Candidate cells for the jittered grid: thousands of tiny trees. */
const GRID_X = 190;
const GRID_Z = 120;
/** Matches the elevation exaggeration the terrain shading uses. */
export const SLOPE_K = 0.35;

/** Steepness of the ground at (x, z): height change per unit of ground, scaled. */
export function slopeAt(m: Mountain, x: number, z: number): number {
  const e = 0.01;
  const hx = (heightAt(m, x + e, z) - heightAt(m, x - e, z)) / (2 * e);
  const hz = (heightAt(m, x, z + e) - heightAt(m, x, z - e)) / (2 * e);
  return Math.hypot(hx, hz) * SLOPE_K;
}

/**
 * How forested the ground is at (x, z), 0..1. Dense in the valley, then breaking into
 * clumps and scattered stragglers toward the ragged tree line, and thin on steep faces.
 * The painter also uses it to tint the ground faintly green under the trees.
 */
export function forestDensity(m: Mountain, x: number, z: number, h: number, slope: number): number {
  const below = treeLineAt(m, x, z) - h;
  if (below <= 0) return 0;
  const toward = smoothstep(0, 0.16, below);
  const clump = valueNoise(x * 30, z * 20, m.raggedSalt + 9);
  const t = toward * 1.15 + (clump - 0.5) * (1.2 - toward);
  // The forest thins away toward the sides, front and far edge, so the map has no box edge.
  // The edge itself wobbles with noise, so the forest ends in ragged tongues.
  const wob = valueNoise(x * 12, z * 12, m.raggedSalt + 31) - 0.5;
  const edge =
    smoothstep(0.02, 0.2, Math.min(x, 1 - x) + 0.1 * wob) *
    smoothstep(0.02, 0.22, z + 0.1 * wob) *
    (1 - smoothstep(0.86, 0.98, z));
  return 0.55 * smoothstep(0.3, 0.75, t) * edge * (1 - 0.9 * smoothstep(0.6, 1.4, slope));
}

/**
 * Plant evergreens on a jittered grid. They shrink as they near the tree line.
 * Returned bucketed by terrain row and sorted back to front within each bucket, so the
 * painter can interleave them with the terrain and let front ridges hide back trees.
 */
export function plantTrees(m: Mountain): Tree[][] {
  const rng = createRng(`${m.seed}:trees`);
  const rows = m.terrain.rows;
  const buckets: Tree[][] = Array.from({ length: rows - 1 }, () => []);
  for (let gz = 0; gz < GRID_Z; gz++) {
    for (let gx = 0; gx < GRID_X; gx++) {
      // Always draw the same numbers per cell so one decision never shifts the rest.
      const x = (gx + rng()) / GRID_X;
      const z = (gz + rng()) / GRID_Z;
      const roll = rng();
      const sizeJitter = rng();
      const tone = rng();
      const h = heightAt(m, x, z);
      if (roll > forestDensity(m, x, z, h, slopeAt(m, x, z))) continue;
      const below = treeLineAt(m, x, z) - h;
      const shrink = 0.6 + 0.4 * smoothstep(0, 0.1, below);
      const size = (0.0105 + 0.0045 * sizeJitter) * depthScale(z) * shrink;
      const row = Math.min(rows - 2, Math.floor(z * (rows - 1)));
      buckets[row]!.push({ x, z, h, size, tone });
    }
  }
  for (const b of buckets) b.sort((a, c) => c.z - a.z);
  return buckets;
}

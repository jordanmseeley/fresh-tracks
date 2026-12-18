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
  /** 0..1, picks the tone set. */
  tone: number;
}

/** Candidate cells for the jittered grid. */
const GRID_X = 90;
const GRID_Z = 50;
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
 * Plant evergreens on a jittered grid below the ragged tree line. They gather in
 * clusters, and thin out and shrink as they near the line and on steep faces.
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
      const below = treeLineAt(m, x, z) - h;
      if (below <= 0) continue;
      // Clumps of forest with clearings between them, then thinning toward the line.
      const clump = valueNoise(x * 14, z * 9, m.raggedSalt + 9);
      let density = (0.15 + 0.85 * smoothstep(0.3, 0.6, clump)) * 0.75;
      density *= smoothstep(0, 0.1, below);
      density *= 1 - 0.9 * smoothstep(0.6, 1.4, slopeAt(m, x, z));
      if (roll > density) continue;
      const shrink = 0.5 + 0.5 * smoothstep(0, 0.1, below);
      const size = (0.028 + 0.014 * sizeJitter) * depthScale(z) * shrink;
      const row = Math.min(rows - 2, Math.floor(z * (rows - 1)));
      buckets[row]!.push({ x, z, h, size, tone });
    }
  }
  for (const b of buckets) b.sort((a, c) => c.z - a.z);
  return buckets;
}

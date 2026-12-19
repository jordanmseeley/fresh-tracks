import { heightAt, treeLineAt, type Mountain } from '../model/mountain';
import { valueNoise } from '../model/noise';
import { createRng } from '../model/rng';
import { depthScale } from './projection';
import { smoothstep } from './palette';

export interface Tree {
  x: number;
  z: number;
  h: number;
  /** Tree height in CSS px, already scaled for depth. */
  size: number;
  /** 0..1, random; the rare low values become the dark accent trees. */
  tone: number;
}

/**
 * Candidate cells for the jittered grid. Fine enough that a dense forest carpets the
 * ground: tens of thousands of trees across the world.
 */
const GRID_X = 340;
const GRID_Z = 200;
/** Matches the elevation exaggeration the terrain shading uses. */
export const SLOPE_K = 0.35;

export interface Shape {
  /** Steepness of the ground at (x, z): height change per unit of ground, scaled. */
  slope: number;
  /** Positive in gullies and hollows, negative on ribs and crests. */
  cup: number;
}

/** Steepness and curvature of the ground at (x, z), from a small cross of samples. */
export function shapeAt(m: Mountain, x: number, z: number): Shape {
  const e = 0.01;
  const c = heightAt(m, x, z);
  const l = heightAt(m, x - e, z);
  const r = heightAt(m, x + e, z);
  const f = heightAt(m, x, z - e);
  const b = heightAt(m, x, z + e);
  const slope = Math.hypot((r - l) / (2 * e), (b - f) / (2 * e)) * SLOPE_K;
  return { slope, cup: (l + r + f + b) / 4 - c };
}

/**
 * How forested the ground is at (x, z), 0..1. Dense carpet in the valleys and on lower
 * slopes, climbing the gullies in fingers and breaking into clumps and stragglers near
 * the ragged tree line, and none on steep faces.
 */
export function forestDensity(m: Mountain, x: number, z: number, h: number, shape: Shape): number {
  // Hollows hold trees a little higher than ribs do.
  const below = treeLineAt(m, x, z) - h + 0.5 * shape.cup;
  if (below <= 0) return 0;
  const toward = smoothstep(0, 0.15, below);
  const clump = valueNoise(x * 34, z * 24, m.raggedSalt + 9);
  const t = toward * 1.2 + (clump - 0.5) * (1.4 - toward);
  const steep = 1 - smoothstep(0.55, 1.2, shape.slope);
  return 0.97 * smoothstep(0.3, 0.75, t) * steep;
}

/**
 * Plant evergreens on a jittered grid, in tens of thousands. They shrink as they near
 * the tree line. Returned bucketed by terrain row and sorted back to front within each
 * bucket, so the painter can interleave them with the terrain and let front ridges hide
 * back trees. Only trees inside [x0, x1] are kept, but every cell draws the same random
 * numbers, so the crop never shifts the rest.
 */
export function plantTrees(m: Mountain, x0 = 0, x1 = 1): Tree[][] {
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
      if (x < x0 - 0.01 || x > x1 + 0.01) continue;
      const h = heightAt(m, x, z);
      // Cheap reject first: nothing grows above the highest the ragged line can reach.
      if (h > m.treeLine + 0.2) continue;
      const shape = shapeAt(m, x, z);
      const dens = forestDensity(m, x, z, h, shape);
      if (roll > dens) continue;
      const shrink = 0.65 + 0.35 * smoothstep(0, 0.1, treeLineAt(m, x, z) - h);
      // About ±20% around the mean.
      const size = 4.9 * (0.8 + 0.4 * sizeJitter) * depthScale(z) * shrink;
      const row = Math.min(rows - 2, Math.floor(z * (rows - 1)));
      buckets[row]!.push({ x, z, h, size, tone });
    }
  }
  for (const b of buckets) b.sort((a, c) => c.z - a.z);
  return buckets;
}

import { heightAt, type Mountain } from '../model/mountain';
import { valueNoise } from '../model/noise';
import { createRng } from '../model/rng';
import { smoothstep } from './palette';
import { shapeAt } from './trees';

/** One thin dark stroke of rock, lying along the fall line of a steep chute. */
export interface Streak {
  x: number;
  z: number;
  h: number;
  /** Unit downhill direction on the ground, and the height change per ground unit along it. */
  dx: number;
  dz: number;
  fall: number;
  /** Length in CSS px. */
  len: number;
  /** 0..1, how dark. */
  tone: number;
}

const GRID_X = 300;
const GRID_Z = 180;
/** Ground steeper than this (see `shapeAt`) can show rock. */
const STEEP_FROM = 1.7;

/**
 * Rock is only ever a streak: short, thin strokes on the steepest ground, aligned with
 * the downhill direction and gathered in clusters, like chutes and cliff bands. Bucketed
 * by terrain row like the trees, so front ridges hide them correctly.
 */
export function plantRock(m: Mountain, x0 = 0, x1 = 1): Streak[][] {
  const rng = createRng(`${m.seed}:rock`);
  const rows = m.terrain.rows;
  const buckets: Streak[][] = Array.from({ length: rows - 1 }, () => []);
  const e = 0.006;
  for (let gz = 0; gz < GRID_Z; gz++) {
    for (let gx = 0; gx < GRID_X; gx++) {
      const x = (gx + rng()) / GRID_X;
      const z = (gz + rng()) / GRID_Z;
      const roll = rng();
      const lenJitter = rng();
      const tone = rng();
      if (x < x0 - 0.01 || x > x1 + 0.01) continue;
      const h = heightAt(m, x, z);
      // Rock lives high on the mountain, above where the trees stop.
      if (h < m.treeLine) continue;
      const { slope } = shapeAt(m, x, z);
      const steep = smoothstep(STEEP_FROM, STEEP_FROM + 0.5, slope);
      if (steep <= 0) continue;
      // Clusters: chutes are a few strokes together, with bare snow between them.
      const cluster = smoothstep(0.55, 0.75, valueNoise(x * 40, z * 30, m.raggedSalt + 21));
      if (roll > 0.85 * steep * cluster) continue;
      const gx_ = (heightAt(m, x + e, z) - heightAt(m, x - e, z)) / (2 * e);
      const gz_ = (heightAt(m, x, z + e) - heightAt(m, x, z - e)) / (2 * e);
      const g = Math.hypot(gx_, gz_);
      if (g < 1e-6) continue;
      const row = Math.min(rows - 2, Math.floor(z * (rows - 1)));
      buckets[row]!.push({
        x,
        z,
        h,
        dx: -gx_ / g,
        dz: -gz_ / g,
        fall: -g,
        len: 7 + 9 * lenJitter * steep,
        tone,
      });
    }
  }
  return buckets;
}

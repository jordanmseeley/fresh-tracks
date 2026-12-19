import { project, type Camera } from './projection';
import { heightAt, type Mountain } from '../model/mountain';
import { createRng } from '../model/rng';
import { shapeAt } from './trees';

/** One bold, tapered dark stroke of rock, lying along the fall line of a steep chute. */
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
  /** Width at the head in CSS px; the stroke tapers to a point. */
  width: number;
  /** 0..1, how dark (1 = darkest). */
  tone: number;
}

/** Ground steeper than this (see `shapeAt`) can show rock. */
const STEEP_FROM = 1.1;
const CANDIDATES = 5000;
/** How many chutes and cliff bands a mountain gets, at most. */
const SITES = 17;
/** Sites are at least this far apart on the ground. */
const SITE_GAP = 0.07;

interface Site {
  x: number;
  z: number;
  score: number;
  /** A cliff band is wider and has more strokes than a chute. */
  band: boolean;
}

/**
 * Rock is a few bold, dark streaks grouped at seeded chute and cliff-band sites on the
 * steepest ground above the tree line, drawn along the fall line. There are no isolated
 * scratches anywhere else. Sites are chosen over the whole world, so a narrow crop only
 * hides some of them. Bucketed by terrain row like the trees, so front ridges hide them.
 */
export function plantRock(m: Mountain, cam?: Camera): Streak[][] {
  const { x0 = 0, x1 = 1 } = cam ?? {};
  const rng = createRng(`${m.seed}:rock`);
  const rows = m.terrain.rows;
  const buckets: Streak[][] = Array.from({ length: rows - 1 }, () => []);

  // Score candidate spots by steepness and by how concave or convex the ground is there.
  const found: Site[] = [];
  for (let n = 0; n < CANDIDATES; n++) {
    const x = 0.05 + 0.9 * rng();
    const z = 0.2 + 0.7 * rng();
    const band = rng() < 0.4;
    const h = heightAt(m, x, z);
    if (h < m.treeLine + 0.03) continue;
    const { slope, cup } = shapeAt(m, x, z);
    if (slope < STEEP_FROM) continue;
    found.push({ x, z, score: slope + 6 * Math.abs(cup) + 0.3 * rng(), band });
  }
  found.sort((a, b) => b.score - a.score || a.x - b.x || a.z - b.z);
  const sites: Site[] = [];
  for (const c of found) {
    if (sites.length === SITES) break;
    if (sites.every((s) => Math.hypot(s.x - c.x, (s.z - c.z) * 1.4) >= SITE_GAP)) sites.push(c);
  }

  const e = 0.006;
  for (const site of sites) {
    const gx0 = (heightAt(m, site.x + e, site.z) - heightAt(m, site.x - e, site.z)) / (2 * e);
    const gz0 = (heightAt(m, site.x, site.z + e) - heightAt(m, site.x, site.z - e)) / (2 * e);
    const g0 = Math.hypot(gx0, gz0);
    if (g0 < 1e-6) continue;
    // Along the fall line, and across it (the strokes sit side by side across the face).
    const fx = -gx0 / g0;
    const fz = -gz0 / g0;
    const count = site.band ? 9 + Math.floor(rng() * 5) : 5 + Math.floor(rng() * 4);
    const spread = site.band ? 0.03 : 0.012;
    for (let n = 0; n < count; n++) {
      const across = (rng() - 0.5) * 2 * spread;
      const along = (rng() - 0.5) * 0.02;
      const lenJitter = rng();
      const tone = rng();
      const x = site.x + -fz * across + fx * along;
      const z = site.z + fx * across + fz * along;
      if (x < x0 - 0.01 || x > x1 + 0.01 || x < 0 || x > 1 || z < 0 || z > 1) continue;
      const h = heightAt(m, x, z);
      const { slope } = shapeAt(m, x, z);
      // Strokes only where the ground is steep, so none float on a gentle shoulder.
      if (h < m.treeLine || slope < STEEP_FROM * 0.8) continue;
      const gx = (heightAt(m, x + e, z) - heightAt(m, x - e, z)) / (2 * e);
      const gz = (heightAt(m, x, z + e) - heightAt(m, x, z - e)) / (2 * e);
      const g = Math.hypot(gx, gz);
      if (g < 1e-6) continue;
      // Paint after the ground under the tip, or the next terrain rows
      // erase the taper. More distant tips need only wait for the head.
      const len = (site.band ? 23 : 34) + 18 * lenJitter;
      let front = z;
      if (cam && gz > 0) {
        const head = project(x, z, h, cam);
        const down = project(x - gx / g, z - gz / g, h - g, cam);
        const scale = Math.hypot(down.px - head.px, down.py - head.py);
        front = Math.max(0, z - (gz / g) * len / scale);
      }
      const row = Math.min(rows - 2, Math.floor(front * (rows - 1)));
      buckets[row]!.push({
        x,
        z,
        h,
        dx: -gx / g,
        dz: -gz / g,
        fall: -g,
        len,
        width: 3.4 + 2 * tone,
        tone,
      });
    }
  }
  return buckets;
}

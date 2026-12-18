import { fbm, ridged, valueNoise } from './noise';
import { createRng, type Rng } from './rng';

/**
 * Ground coordinates: x in [0, 1] left to right, z in [0, 1] front (base) to back
 * (summits). Elevation h is in [0, 1]. The heightfield is row-major with row 0 at
 * the front: heights[row * cols + col].
 */
export interface Terrain {
  cols: number;
  rows: number;
  heights: Float32Array;
}

export interface Peak {
  x: number;
  z: number;
  h: number;
}

export interface TerrainResult {
  terrain: Terrain;
  peaks: Peak[];
  base: { x: number; z: number };
}

const COLS = 220;
const ROWS = 140;
/** Elevation of the flattened base area. */
const BASE_H = 0.06;
const BASE_FLAT_RADIUS = 0.08;
const BASE_BLEND_RADIUS = 0.22;
/** Peaks must be at least this far apart in x (the tests allow 0.2). */
const MIN_PEAK_DX = 0.22;

interface Horn {
  x: number;
  z: number;
  amp: number;
  radius: number;
  ridges: number;
  phase: number;
}

/** Pick 2–3 peak centres toward the back, spread apart in x. */
function pickHorns(rng: Rng): Horn[] {
  const count = rng() < 0.5 ? 2 : 3;
  const horns: Horn[] = [];
  for (let i = 0; i < count; i++) {
    // Spaced across the middle of the world, so any screen's crop holds the massif.
    const x = 0.5 + (i - (count - 1) / 2) * 0.25 + (rng() - 0.5) * 0.04;
    horns.push({
      x,
      z: 0.6 + rng() * 0.22,
      amp: 0.5 + rng() * 0.2,
      radius: 0.34 + rng() * 0.07,
      ridges: 4 + Math.floor(rng() * 3),
      phase: rng() * Math.PI * 2,
    });
  }
  return horns;
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A pyramidal horn: a sharp summit with a few ridges radiating down it. The footprint
 * reaches further along the ridges than between them, which leaves concave faces.
 */
function hornHeight(c: Horn, x: number, z: number, salt: number): number {
  const wx = x + 0.035 * (valueNoise(x * 9, z * 9, salt + 11) - 0.5);
  const wz = z + 0.035 * (valueNoise(x * 9, z * 9, salt + 12) - 0.5);
  const dx = wx - c.x;
  const dz = (wz - c.z) * 0.8;
  const d = Math.hypot(dx, dz);
  const theta = Math.atan2(dz, dx) + 0.5 * (valueNoise(wx * 5, wz * 5, salt + 13) - 0.5);
  // Broad massifs: wide lobes (finger ridges) with a bowl scooped out under the summit
  // on its front face, rather than a needle.
  const ridge = (0.5 + 0.5 * Math.cos(c.ridges * (theta - c.phase))) ** 1.3;
  const reach = c.radius * (0.45 + 0.55 * ridge);
  const t = Math.max(0, 1 - d / reach);
  const bowl = Math.exp(-(((wx - c.x) / 0.1) ** 2 + ((wz - (c.z - 0.13)) / 0.07) ** 2));
  return c.amp * t ** 1.05 - 0.1 * c.amp * bowl;
}

/** Index of the lowest of the 8 neighbours, or -1 if the cell is a pit. */
function steepestDown(h: Float32Array, i: number, j: number): number {
  let best = -1;
  let bestDrop = 0;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue;
      const ni = i + di;
      const nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= COLS || nj >= ROWS) continue;
      const drop = (h[j * COLS + i]! - h[nj * COLS + ni]!) / (di && dj ? 1.414 : 1);
      if (drop > bestDrop) {
        bestDrop = drop;
        best = nj * COLS + ni;
      }
    }
  }
  return best;
}

/** Thermal erosion: ground steeper than the talus angle slumps onto its lower neighbour. */
function thermal(h: Float32Array, iterations: number, talus: number): void {
  for (let it = 0; it < iterations; it++) {
    for (let j = 0; j < ROWS - 1; j++) {
      for (let i = 0; i < COLS - 1; i++) {
        const a = j * COLS + i;
        for (const b of [a + 1, a + COLS]) {
          const diff = h[a]! - h[b]!;
          if (Math.abs(diff) > talus) {
            const move = 0.25 * (Math.abs(diff) - talus) * Math.sign(diff);
            h[a] = h[a]! - move;
            h[b] = h[b]! + move;
          }
        }
      }
    }
  }
}

/**
 * Simple hydraulic erosion (stream power): water runs to the steepest neighbour, and
 * cells carrying more water carve deeper. That cuts gullies and chutes into the faces.
 */
function hydraulic(h: Float32Array, iterations: number, strength: number): void {
  const n = COLS * ROWS;
  const down = new Int32Array(n);
  const flow = new Float32Array(n);
  const order = new Uint32Array(n);
  const buckets = 1024;
  const counts = new Uint32Array(buckets + 1);
  for (let it = 0; it < iterations; it++) {
    // Counting sort by quantised height, highest first, so water flows downhill in order.
    counts.fill(0);
    const key = (v: number) => buckets - 1 - Math.min(buckets - 1, Math.max(0, Math.floor(v * 0.9 * buckets)));
    for (let k = 0; k < n; k++) counts[key(h[k]!) + 1]!++;
    for (let b = 0; b < buckets; b++) counts[b + 1]! += counts[b]!;
    for (let k = 0; k < n; k++) order[counts[key(h[k]!)]!++] = k;
    flow.fill(1);
    for (let k = 0; k < n; k++) {
      const idx = order[k]!;
      const d = steepestDown(h, idx % COLS, Math.floor(idx / COLS));
      down[idx] = d;
      if (d >= 0) flow[d] = flow[d]! + flow[idx]!;
    }
    for (let idx = 0; idx < n; idx++) {
      const d = down[idx]!;
      if (d < 0) continue;
      const drop = h[idx]! - h[d]!;
      h[idx] = h[idx]! - Math.min(drop * 0.5, strength * Math.sqrt(flow[idx]!) * drop);
    }
  }
}

export function generateTerrain(seed: string): TerrainResult {
  const rng = createRng(`${seed}:terrain`);
  const salt = Math.floor(rng() * 0x7fffffff);
  const horns = pickHorns(rng);
  const base = { x: 0.4 + rng() * 0.2, z: 0.1 };
  // The massif's centre: finger ridges radiate from here toward the viewer and the sides.
  const cx = 0.5 + (rng() - 0.5) * 0.1;
  const cz = 0.68 + rng() * 0.06;

  const heights = new Float32Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) {
    const z = j / (ROWS - 1);
    for (let i = 0; i < COLS; i++) {
      const x = i / (COLS - 1);
      // Light domain warping so ridges wander rather than run dead straight.
      const wx = x + 0.08 * (fbm(x * 3, z * 3, salt + 7, 3) - 0.5);
      const wz = z + 0.08 * (fbm(x * 3, z * 3, salt + 8, 3) - 0.5);

      // Polar coordinates about the massif: ridge lines of constant angle fan out from it.
      const u = wx - cx;
      const v = (wz - cz) * 0.9;
      const r = Math.hypot(u * 0.85, v);
      const theta = Math.atan2(v, u) + 0.7 * (fbm(wx * 4, wz * 4, salt + 21, 3) - 0.5);
      // Noise that changes quickly with angle and slowly with radius gives long fingers,
      // and the second octave at a higher frequency splits them into branches.
      const fingers = ridged(theta * 4.2, r * 2.4, salt + 30, 4);
      const spurs = ridged(theta * 11, r * 4.5, salt + 60, 3);
      const ridge = Math.min(1, 0.7 * fingers + 0.45 * spurs);

      // A broad foothill dome around the massif that carries the fingers to the screen's
      // edges, over a ground that tilts up toward the back.
      const dome = (1 - smoothstep(0, 0.78, r)) ** 1.35;
      const tilt = 0.03 + 0.1 * z ** 1.2;
      let h = tilt + 0.34 * dome * (0.2 + 0.8 * ridge ** 1.15);

      let horn = 0;
      for (const c of horns) horn += hornHeight(c, x, z, salt);
      // Horns are carved by the same fingers, so the ridges run on into the foothills.
      h += horn * (0.55 + 0.75 * ridge);
      heights[j * COLS + i] = h;
    }
  }

  thermal(heights, 6, 0.013);
  hydraulic(heights, 7, 0.014);

  // A ragged skyline: small notches and jags, strongest near the summits. Added after
  // erosion so the gullies don't smooth them away.
  let hi = 0;
  for (const h of heights) hi = Math.max(hi, h);
  for (let j = 0; j < ROWS; j++) {
    for (let i = 0; i < COLS; i++) {
      const x = i / (COLS - 1);
      const z = j / (ROWS - 1);
      const k = j * COLS + i;
      const high = smoothstep(0.45, 0.85, heights[k]! / hi);
      heights[k] = heights[k]! + 0.04 * hi * high * (ridged(x * 38, z * 26, salt + 500, 2) - 0.45);
    }
  }

  // Normalise to [0, 1], and ease the area around the base down to a flat shelf.
  let lo = Infinity;
  hi = -Infinity;
  for (const h of heights) {
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  for (let j = 0; j < ROWS; j++) {
    const z = j / (ROWS - 1);
    for (let i = 0; i < COLS; i++) {
      const x = i / (COLS - 1);
      const k = j * COLS + i;
      const h = (heights[k]! - lo) / (hi - lo);
      const d = Math.hypot(x - base.x, z - base.z);
      const keep = smoothstep(BASE_FLAT_RADIUS, BASE_BLEND_RADIUS, d);
      heights[k] = Math.min(1, Math.max(0, BASE_H + (h - BASE_H) * keep));
    }
  }

  const terrain: Terrain = { cols: COLS, rows: ROWS, heights };
  return { terrain, peaks: findPeaks(terrain), base };
}

/**
 * Peaks are real local maxima of the heightfield: greedily take the highest ones that
 * are far enough apart in x, up to three, ignoring foothills well below the top.
 */
function findPeaks(t: Terrain): Peak[] {
  const { cols, rows, heights } = t;
  const candidates: Peak[] = [];
  for (let j = 1; j < rows - 1; j++) {
    for (let i = 1; i < cols - 1; i++) {
      const h = heights[j * cols + i]!;
      let isMax = true;
      for (let dj = -1; dj <= 1 && isMax; dj++) {
        for (let di = -1; di <= 1; di++) {
          if ((di || dj) && heights[(j + dj) * cols + i + di]! > h) {
            isMax = false;
            break;
          }
        }
      }
      if (isMax) candidates.push({ x: i / (cols - 1), z: j / (rows - 1), h });
    }
  }
  candidates.sort((a, b) => b.h - a.h || a.x - b.x || a.z - b.z);
  const top = candidates[0]!.h;
  const peaks: Peak[] = [];
  // Prefer clearly separate summits; if the horns merged into one massif, settle for lower
  // shoulders so there are always at least two.
  for (const floor of [0.55, 0.4, 0.25, 0]) {
    peaks.length = 0;
    for (const c of candidates) {
      if (peaks.length === 3 || c.h < top * floor) break;
      if (peaks.every((p) => Math.abs(p.x - c.x) >= MIN_PEAK_DX)) peaks.push(c);
    }
    if (peaks.length >= 2) break;
  }
  return peaks;
}

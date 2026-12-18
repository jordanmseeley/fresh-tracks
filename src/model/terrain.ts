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

const COLS = 160;
const ROWS = 100;
/** Elevation of the flattened base area. */
const BASE_H = 0.06;
const BASE_FLAT_RADIUS = 0.08;
const BASE_BLEND_RADIUS = 0.22;
/** Peaks must be at least this far apart in x (the tests allow 0.2). */
const MIN_PEAK_DX = 0.22;

/** Integer hash to [0, 1) for lattice noise. */
function lattice(ix: number, iy: number, salt: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in [0, 1). */
function valueNoise(x: number, y: number, salt: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = fade(x - ix);
  const fy = fade(y - iy);
  const a = lattice(ix, iy, salt);
  const b = lattice(ix + 1, iy, salt);
  const c = lattice(ix, iy + 1, salt);
  const d = lattice(ix + 1, iy + 1, salt);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal Brownian motion: layered noise, roughly in [0, 1). */
function fbm(x: number, y: number, salt: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let o = 0; o < 4; o++) {
    sum += amp * valueNoise(x * freq, y * freq, salt + o * 101);
    amp /= 2;
    freq *= 2;
  }
  return sum / 0.9375;
}

/** Pick 2–3 peak centres toward the back, spread apart in x. */
function pickCentres(rng: Rng): { x: number; z: number; amp: number }[] {
  const count = rng() < 0.5 ? 2 : 3;
  const slot = 0.84 / count;
  const centres = [];
  for (let i = 0; i < count; i++) {
    // One centre per slot keeps them well apart; jitter stays inside the slot's middle.
    const x = 0.08 + slot * (i + 0.4 + rng() * 0.2);
    centres.push({ x, z: 0.55 + rng() * 0.3, amp: 0.7 + rng() * 0.3 });
  }
  return centres;
}

function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

export function generateTerrain(seed: string): TerrainResult {
  const rng = createRng(`${seed}:terrain`);
  const salt = Math.floor(rng() * 0x7fffffff);
  const centres = pickCentres(rng);
  const base = { x: 0.4 + rng() * 0.2, z: 0.1 };

  const raw = new Float32Array(COLS * ROWS);
  let lo = Infinity;
  let hi = -Infinity;
  for (let j = 0; j < ROWS; j++) {
    const z = j / (ROWS - 1);
    for (let i = 0; i < COLS; i++) {
      const x = i / (COLS - 1);
      // A broad back ridge between the peaks, then a bump per peak, then detail.
      let h = 0.15 * z + 0.3 * Math.exp(-(((z - 0.72) / 0.25) ** 2));
      for (const c of centres) {
        h += c.amp * Math.exp(-(((x - c.x) / 0.09) ** 2 + ((z - c.z) / 0.12) ** 2));
      }
      h += 0.18 * (0.25 + z) * fbm(x * 6, z * 4, salt);
      raw[j * COLS + i] = h;
      if (h < lo) lo = h;
      if (h > hi) hi = h;
    }
  }

  // Normalise to [0, 1], then ease the area around the base down to a flat shelf.
  const heights = new Float32Array(COLS * ROWS);
  for (let j = 0; j < ROWS; j++) {
    const z = j / (ROWS - 1);
    for (let i = 0; i < COLS; i++) {
      const x = i / (COLS - 1);
      const h = (raw[j * COLS + i]! - lo) / (hi - lo);
      const d = Math.hypot(x - base.x, z - base.z);
      const keep = smoothstep(BASE_FLAT_RADIUS, BASE_BLEND_RADIUS, d);
      heights[j * COLS + i] = Math.min(1, Math.max(0, BASE_H + (h - BASE_H) * keep));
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
  for (const c of candidates) {
    if (peaks.length === 3 || c.h < top * 0.55) break;
    if (peaks.every((p) => Math.abs(p.x - c.x) >= MIN_PEAK_DX)) peaks.push(c);
  }
  return peaks;
}

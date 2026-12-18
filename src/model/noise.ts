/** Pure, seedable lattice noise shared by the terrain and the tree line. */

/** Integer hash to [0, 1) for lattice noise. */
function lattice(ix: number, iy: number, salt: number): number {
  let h = Math.imul(ix, 0x27d4eb2d) ^ Math.imul(iy, 0x165667b1) ^ salt;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * (3 - 2 * t);

/** Smooth value noise in [0, 1). */
export function valueNoise(x: number, y: number, salt: number): number {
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
export function fbm(x: number, y: number, salt: number, octaves = 4): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  for (let o = 0; o < octaves; o++) {
    sum += amp * valueNoise(x * freq, y * freq, salt + o * 101);
    norm += amp;
    amp /= 2;
    freq *= 2;
  }
  return sum / norm;
}

/**
 * Ridged noise in [0, 1]: sharp creases where the underlying noise crosses its middle,
 * so slopes break into arêtes rather than smooth hills. Higher octaves are weighted by
 * the ridge below them, which keeps the detail on the crests.
 */
export function ridged(x: number, y: number, salt: number, octaves = 5): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = 1;
  let weight = 1;
  for (let o = 0; o < octaves; o++) {
    const r = 1 - Math.abs(2 * valueNoise(x * freq, y * freq, salt + o * 131) - 1);
    const v = r * r * weight;
    sum += amp * v;
    norm += amp;
    weight = Math.min(1, Math.max(0, v * 1.6));
    amp /= 2;
    freq *= 2.03;
  }
  return sum / norm;
}

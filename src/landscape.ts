import { createRng } from './model/rng';
import { fbm } from './model/noise';
const clamp = (a: number) => Math.max(0, Math.min(1, a));
const bell = (v: number) => Math.exp(-v * v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

export function landscape(seed: string) {
  const rng = createRng(seed + ':valley');
  const salt = Math.floor(rng() * 1e7);
  const jitter = () => (rng() - 0.5) * 0.07;
  const base = 0.49 + jitter();
  const left = 0.24 + jitter();
  const right = 0.79 + jitter();
  const bend = jitter();
  const cols = 460,
    rows = 260,
    stride = cols + 1;
  const field = new Float32Array(stride * (rows + 1));
  const stands = new Float32Array(field.length);
  const phase = rng() * Math.PI * 2;
  const cover = new Float32Array(field.length);
  // Each cross-section follows a valley floor and two curving spines.
  // Moving their heads, widths and connecting saddle changes the whole drainage.
  // Sample the smooth terrain on alternate vertices. Interpolate before cutting
  // narrow trails so forest edges and trail lines retain full resolution.
  for (let j = 0; j <= rows; j += 2) {
    const z = j / rows;
    const t = clamp((z - 0.12) / 0.75);
    const valley = base + bend * Math.sin(6 * z) + 0.04 * t;
    for (let i = 0; i <= cols; i += 2) {
      const x = i / cols,
        k = j * stride + i;
      const u = x + 0.037 * (fbm(x * 5, z * 4, salt) - 0.5);
      const v = z + 0.033 * (fbm(x * 6, z * 3, salt + 1) - 0.5);
      const spine = (cx: number, top: number, width: number, amp: number) => {
        const cross = (u - cx) / width;
        const rise = clamp((v + 0.14) / (top + 0.14));
        return amp * bell(cross) * rise ** 1.25 * bell(Math.max(0, v - top) / 0.115);
      };

      // Offset the two watersheds. An inside spur divides the broad western
      // face while the shorter east ridge bends toward the valley floor.
      const westAxis = lerp(base - 0.37, left, t) + 0.045 * Math.sin(5 * z + phase) * (1 - t);
      const eastAxis =
        lerp(base + 0.39, right, clamp(t * 1.17)) + 0.045 * Math.sin(6 * z + phase + 2) * (1 - t);
      const west = spine(westAxis, 0.835, 0.215 + 0.055 * (1 - t), 0.91);
      const east = spine(eastAxis, 0.745, 0.175 + 0.05 * t, 0.72);
      const saddle = spine(valley + 0.035, 0.81, 0.23, 0.43);
      const spur = spine(lerp(base - 0.055, left + 0.15, t), 0.6, 0.086, 0.39);
      const basin = bell((u - base) / 0.11) * bell((v - 0.135) / 0.125);
      const foot =
        0.24 * bell((u - 0.015) / 0.19) * bell((v - 0.19) / 0.3) +
        0.17 * bell((u - 0.965) / 0.25) * bell((v - 0.29) / 0.23);
      // Long branching folds soften toward the base and the skyline.
      const cross = (u - valley) / (0.49 + 0.5 * t) + 0.034 * Math.sin(7 * v + phase);
      const folds =
        (fbm(cross * 16, v * 2.2, salt + 42, 3) - 0.5) * 0.17 +
        (fbm(cross * 6, v * 3, salt + 27, 3) - 0.5) * 0.16;
      const rise = Math.hypot(west, east, saddle, spur);
      field[k] = clamp(0.043 + foot + (1 - basin) * (rise + folds * bell((v - 0.48) / 0.35)));

      // Broad, meandering openings with unequal forks and soft edges.
      let gap = bell((u - base) / 0.084) * bell((v - 0.15) / 0.059);
      // Open a glade on the saddle and leave isolated copses along its margins.
      const clearing =
        bell((u - valley + 0.045 + 0.038 * Math.sin(7 * v + phase)) / 0.055) * bell((v - 0.56) / 0.19);
      gap = Math.max(gap, clearing * (0.52 + fbm(u * 23, v * 9, salt + 96)));
      const stand = fbm(u * 9 + v * 2, v * 6, salt + 56, 3);
      const patch = fbm(u * 31, v * 17, salt + 70, 3);
      stands[k] = stand;
      const density = clamp((stand * 0.58 + patch * 0.42 - 0.21) * 3.5);
      const timber = clamp((0.93 + 0.14 * (patch - 0.5) - field[k]) * 8);
      cover[k] = clamp(1 - gap * 1.55) * timber * (0.17 + 0.83 * density);
    }
  }
  for (const layer of [field, stands, cover]) {
    for (let j = 0; j <= rows; j += 2) {
      for (let i = 1; i < cols; i += 2) {
        const k = j * stride + i;
        layer[k] = (layer[k - 1] + layer[k + 1]) / 2;
      }
    }
    for (let j = 1; j < rows; j += 2) {
      for (let k = j * stride; k < (j + 1) * stride; k++)
        layer[k] = (layer[k - stride] + layer[k + stride]) / 2;
    }
  }
  return { field, cover, stands, cols, rows, stride, salt, base, left, right };
}

import { type Mountain } from '../model/mountain';
import { valueNoise } from '../model/noise';
import { project } from './projection';
import { fogAmount, palette, smoothstep, type RGB } from './palette';
import { SLOPE_K, forestDensity, plantTrees, type Tree } from './trees';

/** Light from the upper left, and a little toward the viewer. */
const LIGHT = norm([-0.7, 0.55, -0.3]);
const FLAT_LIT = LIGHT[1];

function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Attributes per grid vertex, interpolated across each triangle and shaded per pixel. */
const ATTRS = 5;
const A_LIGHT = 0; // how much the surface faces the light (raw dot product)
const A_ROCK = 1; // 0..1: small dark streaks in chutes and on steep faces
const A_GREEN = 2; // 0..1: valley green showing through
const A_FOG = 3; // 0..1: haze over distant ground
const A_ALPHA = 4; // 0..1: edges dissolve into the valley backdrop

/** Opacity at ground (x, z): the sides, front and far edge all melt away. */
function edgeAlpha(x: number, z: number): number {
  return smoothstep(0, 0.1, Math.min(x, 1 - x)) * smoothstep(0, 0.07, z) * (1 - smoothstep(0.9, 1, z));
}

/** Per-vertex attributes for the whole grid. Normals use central differences over the grid. */
function vertexAttributes(m: Mountain): Float32Array {
  const { cols, rows, heights } = m.terrain;
  const out = new Float32Array(cols * rows * ATTRS);
  for (let j = 0; j < rows; j++) {
    const jm = Math.max(0, j - 1);
    const jp = Math.min(rows - 1, j + 1);
    const z = j / (rows - 1);
    for (let i = 0; i < cols; i++) {
      const im = Math.max(0, i - 1);
      const ip = Math.min(cols - 1, i + 1);
      const x = i / (cols - 1);
      const h = heights[j * cols + i]!;
      const hx = ((heights[j * cols + ip]! - heights[j * cols + im]!) / (ip - im)) * (cols - 1);
      const hz = ((heights[jp * cols + i]! - heights[jm * cols + i]!) / (jp - jm)) * (rows - 1);
      const [nx, ny, nz] = norm([-hx * SLOPE_K, 1, -hz * SLOPE_K]);
      const slope = Math.hypot(hx, hz) * SLOPE_K;
      const o = (j * cols + i) * ATTRS;
      out[o + A_LIGHT] = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      // Rock is only a streak: steep ground, broken up by noise stretched down the fall line.
      const streak = smoothstep(0.5, 0.75, valueNoise(x * 130, z * 26, m.raggedSalt + 21));
      out[o + A_ROCK] = smoothstep(2.0, 3.2, slope) * (0.15 + 0.85 * streak) * smoothstep(0.1, 0.2, h);
      const dens = forestDensity(m, x, z, h, slope);
      out[o + A_GREEN] = Math.min(1, 1 - smoothstep(0.07, 0.13, h) + 0.3 * dens);
      out[o + A_FOG] = fogAmount(z);
      out[o + A_ALPHA] = edgeAlpha(x, z);
    }
  }
  return out;
}

const c3 = (c: RGB) => [c[0], c[1], c[2]] as const;
const SNOW_L = c3(palette.snow.lit);
const SNOW_S = c3(palette.snow.shadow);
const ROCK_L = c3(palette.rock.lit);
const ROCK_S = c3(palette.rock.shadow);
const GREEN_L = c3(palette.meadow.lit);
const GREEN_S = c3(palette.meadow.shadow);
const FOG = c3(palette.fog);

/** Renders terrain and trees (transparent elsewhere) at `widthPx` across the map. */
export function renderTerrainLayer(m: Mountain, widthPx: number, aspect: number): HTMLCanvasElement {
  const W = Math.round(widthPx);
  const unit = W / aspect;
  const H = Math.round(unit);
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(W, H);
  const buf = new Uint32Array(image.data.buffer);

  const { cols, rows, heights } = m.terrain;
  const attr = vertexAttributes(m);
  // Project every grid vertex once, into layer pixels.
  const sx = new Float32Array(cols * rows);
  const sy = new Float32Array(cols * rows);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p = project(i / (cols - 1), j / (rows - 1), heights[j * cols + i]!, aspect);
      sx[j * cols + i] = p.px * unit;
      sy[j * cols + i] = p.py * unit;
    }
  }

  const tri = (a: number, b: number, c: number) => rasterTriangle(buf, W, H, sx, sy, attr, a, b, c);
  const trees = plantTrees(m);
  // Back to front: each row of ground, then the trees standing on it.
  for (let j = rows - 2; j >= 0; j--) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      tri(a, a + 1, a + cols);
      tri(a + 1, a + cols + 1, a + cols);
    }
    for (const t of trees[j]!) drawTree(buf, W, H, t, unit, aspect);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Shades one pixel from interpolated attributes and returns it packed as ABGR. */
function shadePixel(light: number, rock: number, green: number, fog: number, alpha: number): number {
  // A steep contrast curve: crisp lit faces and crisp blue shadow, with a thin soft edge.
  let t = 0.5 + (light - FLAT_LIT) * 2.8;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const lit = t * t * (3 - 2 * t);
  let r = SNOW_S[0] + (SNOW_L[0] - SNOW_S[0]) * lit;
  let g = SNOW_S[1] + (SNOW_L[1] - SNOW_S[1]) * lit;
  let b = SNOW_S[2] + (SNOW_L[2] - SNOW_S[2]) * lit;
  // Thresholded per pixel, so streaks have crisp edges instead of a blurred smudge.
  rock = rock < 0.4 ? 0 : Math.min(1, (rock - 0.4) * 6) * 0.75;
  if (rock > 0) {
    r += (ROCK_S[0] + (ROCK_L[0] - ROCK_S[0]) * lit - r) * rock;
    g += (ROCK_S[1] + (ROCK_L[1] - ROCK_S[1]) * lit - g) * rock;
    b += (ROCK_S[2] + (ROCK_L[2] - ROCK_S[2]) * lit - b) * rock;
  }
  if (green > 0) {
    r += (GREEN_S[0] + (GREEN_L[0] - GREEN_S[0]) * lit - r) * green;
    g += (GREEN_S[1] + (GREEN_L[1] - GREEN_S[1]) * lit - g) * green;
    b += (GREEN_S[2] + (GREEN_L[2] - GREEN_S[2]) * lit - b) * green;
  }
  r += (FOG[0] - r) * fog;
  g += (FOG[1] - g) * fog;
  b += (FOG[2] - b) * fog;
  const a = alpha <= 0 ? 0 : alpha >= 1 ? 255 : (alpha * 255) | 0;
  return ((a << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
}

/**
 * Gouraud-style triangle fill: attributes are interpolated per pixel and shaded there,
 * so light and colour vary smoothly across a face, with no per-quad steps or streaks.
 * Triangles are grown by a hair so neighbours overlap and no seam shows.
 */
function rasterTriangle(
  buf: Uint32Array,
  W: number,
  H: number,
  sx: Float32Array,
  sy: Float32Array,
  attr: Float32Array,
  v0: number,
  v1: number,
  v2: number,
): void {
  const x0 = sx[v0]!, y0 = sy[v0]!, x1 = sx[v1]!, y1 = sy[v1]!, x2 = sx[v2]!, y2 = sy[v2]!;
  const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
  if (Math.abs(det) < 1e-6) return;
  const minX = Math.max(0, Math.floor(Math.min(x0, x1, x2) - 0.5));
  const maxX = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(0, Math.floor(Math.min(y0, y1, y2) - 0.5));
  const maxY = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
  const inv = 1 / det;
  // Barycentric weights are linear in (x, y): w = c + dx * x + dy * y.
  const w0dx = (y1 - y2) * inv, w0dy = (x2 - x1) * inv, w0c = (x1 * y2 - x2 * y1) * inv;
  const w1dx = (y2 - y0) * inv, w1dy = (x0 - x2) * inv, w1c = (x2 * y0 - x0 * y2) * inv;
  const o0 = v0 * ATTRS, o1 = v1 * ATTRS, o2 = v2 * ATTRS;
  const eps = 0.06;
  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = w0c + w0dx * px + w0dy * py;
      const w1 = w1c + w1dx * px + w1dy * py;
      const w2 = 1 - w0 - w1;
      if (w0 < -eps || w1 < -eps || w2 < -eps) continue;
      const light = w0 * attr[o0]! + w1 * attr[o1]! + w2 * attr[o2]!;
      const rock = w0 * attr[o0 + 1]! + w1 * attr[o1 + 1]! + w2 * attr[o2 + 1]!;
      const green = w0 * attr[o0 + 2]! + w1 * attr[o1 + 2]! + w2 * attr[o2 + 2]!;
      const fog = w0 * attr[o0 + 3]! + w1 * attr[o1 + 3]! + w2 * attr[o2 + 3]!;
      const alpha = w0 * attr[o0 + 4]! + w1 * attr[o1 + 4]! + w2 * attr[o2 + 4]!;
      buf[y * W + x] = shadePixel(light, rock, green, fog, alpha);
    }
  }
}

const pack = (r: number, g: number, b: number) => ((255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
const lerp3 = (a: RGB, b: RGB, t: number, fog: number) => {
  const r = a[0] + (b[0] - a[0]) * t;
  const g = a[1] + (b[1] - a[1]) * t;
  const bl = a[2] + (b[2] - a[2]) * t;
  return pack(r + (FOG[0] - r) * fog, g + (FOG[1] - g) * fog, bl + (FOG[2] - bl) * fog);
};

/**
 * One tiny conifer: a narrow vertical dab, bright on the lit left and dark on the right,
 * with a small blue cast shadow on the ground beside it. Written straight into the buffer.
 */
function drawTree(buf: Uint32Array, W: number, H: number, t: Tree, unit: number, aspect: number): void {
  if (edgeAlpha(t.x, t.z) < 0.3) return;
  const { px, py } = project(t.x, t.z, t.h, aspect);
  const cx = Math.floor(px * unit);
  const base = Math.round(py * unit);
  const th = Math.max(4, Math.round(t.size * unit));
  const tw = Math.max(3, Math.round(th * 0.5));
  if (cx < 0 || cx >= W || base < 0 || base - th < 0 || base >= H) return;
  const fog = fogAmount(t.z) * 0.9;
  const { light, mid, dark, cast } = palette.tree;
  const litTop = lerp3(mid, light, 0.5 + 0.5 * t.tone, fog);
  const litLow = lerp3(mid, light, 0.15 + 0.4 * t.tone, fog);
  const shadeTop = lerp3(dark, mid, 0.35 * t.tone, fog);
  const shadeLow = lerp3(dark, mid, 0.05, fog);

  // Cast shadow first, so the tree covers its own root: ground tinted blue to the lower right.
  const reach = Math.round(th * 0.8);
  for (let dy = -1; dy <= 1; dy++) {
    const y = base + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = 0; dx <= reach; dx++) {
      const x = cx + dx;
      if (x >= W) break;
      const old = buf[y * W + x]!;
      if (old >>> 24 === 0) continue;
      const k = 0.45 * (1 - dx / (reach + 1)) * (dy === 0 ? 1 : 0.6);
      const or = old & 255, og = (old >>> 8) & 255, ob = (old >>> 16) & 255;
      buf[y * W + x] =
        (old & 0xff000000) |
        (((ob + (cast[2] - ob) * k) | 0) << 16) |
        (((og + (cast[1] - og) * k) | 0) << 8) |
        ((or + (cast[0] - or) * k) | 0);
    }
  }
  for (let row = 0; row < th; row++) {
    const y = base - th + 1 + row;
    const f = row / (th - 1);
    // A narrow spire widening downward, like a stamped fir.
    const half = 0.6 + f * (tw / 2 - 0.1);
    const lo = Math.round(cx - half);
    const hi = Math.round(cx + half);
    const left = f < 0.5 ? litTop : litLow;
    const right = f < 0.5 ? shadeTop : shadeLow;
    for (let x = lo; x < hi; x++) {
      if (x < 0 || x >= W) continue;
      buf[y * W + x] = x < cx ? left : right;
    }
  }
}

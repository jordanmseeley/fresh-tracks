import { heightAt, type CrestPoint, type Mountain } from '../model/mountain';
import { project, type Camera } from './projection';
import { fogAmount, mix, palette, smoothstep, type RGB } from './palette';
import { SLOPE_K, plantTrees, type Tree } from './trees';
import { plantRock, type Streak } from './rock';

/** Light from the upper left, raised enough to leave snow visible in the bowls. */
const LIGHT = norm([-0.72, 0.74, -0.48]);
const FLAT_LIT = LIGHT[1];

function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Attributes per grid vertex, interpolated across each triangle and shaded per pixel. */
const ATTRS = 4;
const A_LIGHT = 0; // form shade: how much the surface faces the light (raw dot product)
const A_GREEN = 1; // 0..1: valley-floor green showing through the snow
const A_FOG = 2; // 0..1: haze over distant ground
const A_SHADOW = 3; // cast shadow: how far terrain up-light rises above the light ray (>0 = shadow)

/** Width of the cast-shadow edge in `A_SHADOW` units; about a pixel or two on screen. */
const SHADOW_EDGE = 0.0018;

/**
 * How far the terrain toward the light stands above the ray from (x, z) at height h
 * (both in the same exaggerated units as the shading). Positive means the point is in
 * shadow. It is continuous, so interpolating it and thresholding per pixel gives a crisp
 * edge that follows the casting ridge, not a blur of the grid.
 */
function shadowMargin(m: Mountain, x: number, z: number, h: number): number {
  const lx = LIGHT[0];
  const lz = LIGHT[2];
  const horiz = Math.hypot(lx, lz);
  const rise = LIGHT[1] / horiz; // ray height gained per ground unit toward the light
  const step = 0.9 / (m.terrain.cols - 1);
  const dx = (lx / horiz) * step;
  const dz = (lz / horiz) * step;
  let best = -1;
  const h0 = h * SLOPE_K;
  for (let n = 1; n < 64; n++) {
    const px = x + dx * n;
    const pz = z + dz * n;
    if (px < 0 || px > 1 || pz < 0) break;
    const ray = h0 + rise * step * n;
    // Nothing in the world is taller than the ray from here on.
    if (ray > SLOPE_K) break;
    const over = heightAt(m, px, pz) * SLOPE_K - ray;
    if (over > best) best = over;
  }
  return best;
}

/** Everything the renderer needs per grid vertex, computed once. */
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
      const k = j * cols + i;
      out[k * ATTRS + A_LIGHT] = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      // Only the lowest valley floor tints warm; everything above it is snow.
      out[k * ATTRS + A_GREEN] = 0.4 * (1 - smoothstep(0.04, 0.08, h));
      out[k * ATTRS + A_FOG] = fogAmount(z);
      out[k * ATTRS + A_SHADOW] = shadowMargin(m, x, z, h);
    }
  }
  // Erosion gullies are one cell wide; unsmoothed, their normals flicker into vertical
  // streaks on steep faces. Two light box blurs of the form shade remove those while the
  // per-pixel threshold keeps the ridge edges themselves crisp.
  blurAttr(out, cols, rows, A_LIGHT);
  blurAttr(out, cols, rows, A_LIGHT);
  return out;
}

/** One 3x3 box blur of a single attribute, in place. */
function blurAttr(attr: Float32Array, cols: number, rows: number, which: number): void {
  const src = Float32Array.from({ length: cols * rows }, (_, k) => attr[k * ATTRS + which]!);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      let sum = 0;
      let n = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const a = i + di;
          const b = j + dj;
          if (a < 0 || b < 0 || a >= cols || b >= rows) continue;
          sum += src[b * cols + a]!;
          n++;
        }
      }
      attr[(j * cols + i) * ATTRS + which] = sum / n;
    }
  }
}

/** Bilinear sample of one vertex attribute at ground (x, z). */
function sampleAttr(attr: Float32Array, m: Mountain, x: number, z: number, which: number): number {
  const { cols, rows } = m.terrain;
  const fx = Math.min(1, Math.max(0, x)) * (cols - 1);
  const fz = Math.min(1, Math.max(0, z)) * (rows - 1);
  const i = Math.min(cols - 2, Math.floor(fx));
  const j = Math.min(rows - 2, Math.floor(fz));
  const tx = fx - i;
  const tz = fz - j;
  const at = (c: number, r: number) => attr[(r * cols + c) * ATTRS + which]!;
  return (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - tz) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * tz;
}

/** 0 (shade) to 1 (full sun): the one light value that terrain, trees and crests share. */
function litAmount(light: number, shadow: number): number {
  let t = 0.59 + (light - FLAT_LIT) * 2.1;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const form = t * t * (3 - 2 * t);
  const s = shadow / SHADOW_EDGE;
  const cast = s <= -1 ? 0 : s >= 1 ? 1 : 0.5 + 0.5 * s;
  return (0.22 + 0.78 * form) * (1 - cast);
}

const c3 = (c: RGB) => [c[0], c[1], c[2]] as const;
const SNOW_L = c3(palette.snow.lit);
const SNOW_S = c3(palette.snow.shadow);
const GREEN_L = c3(palette.meadow.lit);
const GREEN_S = c3(palette.meadow.shadow);
const FOG = c3(palette.fog);

/**
 * Renders terrain, trees and rock streaks (transparent where there is no ground, i.e.
 * only above the far edge) at `k` layer pixels per CSS pixel of the camera.
 */
export function renderTerrainLayer(m: Mountain, cam: Camera, k: number): HTMLCanvasElement {
  const W = Math.round(cam.w * k);
  const H = Math.round(cam.h * k);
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
      const p = project(i / (cols - 1), j / (rows - 1), heights[j * cols + i]!, cam);
      sx[j * cols + i] = p.px * k;
      sy[j * cols + i] = p.py * k;
    }
  }

  const tri = (a: number, b: number, c: number) => rasterTriangle(buf, W, H, sx, sy, attr, a, b, c);
  const trees = plantTrees(m, cam.x0, cam.x1);
  const rock = plantRock(m, cam);
  const atlas = new TreeAtlas(k);
  const crests = bucketCrests(m, cam, cam.x0, cam.x1);
  // Back to front: each row of ground, then the rock and trees standing on it.
  for (let j = rows - 2; j >= 0; j--) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      tri(a, a + 1, a + cols);
      tri(a + 1, a + cols + 1, a + cols);
    }
    for (const c of crests[j]!) drawCrest(buf, W, H, c, cam, k, attr, m);
    for (const s of rock[j]!) drawStreak(buf, W, H, s, cam, k);
    for (const t of trees[j]!) drawTree(buf, W, H, t, cam, k, atlas, attr, m);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Shades one pixel from interpolated attributes and returns it packed as ABGR. */
function shadePixel(light: number, green: number, fog: number, shadow: number): number {
  const lit = litAmount(light, shadow);
  let r = SNOW_S[0] + (SNOW_L[0] - SNOW_S[0]) * lit;
  let g = SNOW_S[1] + (SNOW_L[1] - SNOW_S[1]) * lit;
  let b = SNOW_S[2] + (SNOW_L[2] - SNOW_S[2]) * lit;
  if (green > 0) {
    r += (GREEN_S[0] + (GREEN_L[0] - GREEN_S[0]) * lit - r) * green;
    g += (GREEN_S[1] + (GREEN_L[1] - GREEN_S[1]) * lit - g) * green;
    b += (GREEN_S[2] + (GREEN_L[2] - GREEN_S[2]) * lit - b) * green;
  }
  r += (FOG[0] - r) * fog;
  g += (FOG[1] - g) * fog;
  b += (FOG[2] - b) * fog;
  return ((255 << 24) | ((b | 0) << 16) | ((g | 0) << 8) | (r | 0)) >>> 0;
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
  if (minX > maxX || minY > maxY) return;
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
      const green = w0 * attr[o0 + 1]! + w1 * attr[o1 + 1]! + w2 * attr[o2 + 1]!;
      const fog = w0 * attr[o0 + 2]! + w1 * attr[o1 + 2]! + w2 * attr[o2 + 2]!;
      const shadow = w0 * attr[o0 + 3]! + w1 * attr[o1 + 3]! + w2 * attr[o2 + 3]!;
      buf[y * W + x] = shadePixel(light, green, fog, shadow);
    }
  }
}

const pack = (c: RGB) => ((255 << 24) | ((c[2] | 0) << 16) | ((c[1] | 0) << 8) | (c[0] | 0)) >>> 0;

/** A pre-rendered tree: opaque pixels relative to the base of its trunk, plus its shadow. */
interface Sprite {
  /** x, y offsets from the base centre, with a packed colour, for each opaque pixel. */
  dx: Int8Array;
  dy: Int8Array;
  col: Uint32Array;
  /** Shadow reach: ground pixels to the lower right of the base. */
  reach: number;
}

const TONES = palette.tree.variants.length;
const FOGS = 6;

/**
 * A few dozen tiny conifers, drawn once and blitted tens of thousands of times. Each is a
 * vertical dab with a lighter left side and a bright tip, in one of four light variants.
 */
class TreeAtlas {
  private sprites = new Map<number, Sprite>();
  constructor(private k: number) {}

  /** Picks the sprite for a tree of `size` CSS px, light variant 0..3, at fog level 0..1. */
  get(size: number, variant: number, fog: number): Sprite {
    const th = Math.max(3, Math.round(size * this.k));
    const fi = Math.min(FOGS - 1, Math.floor(fog * FOGS));
    const key = (th * TONES + variant) * FOGS + fi;
    let s = this.sprites.get(key);
    if (!s) {
      s = makeSprite(th, variant, (fi / (FOGS - 1)) * 0.9);
      this.sprites.set(key, s);
    }
    return s;
  }
}

function makeSprite(th: number, variant: number, fog: number): Sprite {
  const { light, mid, dark } = palette.tree.variants[variant]!;
  const tw = th < 5 ? 3 : th < 7 ? 4 : th < 10 ? 5 : 6;
  const dx: number[] = [];
  const dy: number[] = [];
  const col: number[] = [];
  // Far trees go paler and bluer: toward the haze, with a touch of extra blue.
  const hazy = (c: RGB) => pack(mix(mix(c, [70, 120, 190], fog * 0.25), palette.fog, fog));
  for (let r = 0; r < th; r++) {
    const f = th > 1 ? r / (th - 1) : 0;
    // A narrow spire widening downward, like a stamped fir.
    const w = Math.max(1, Math.round(1 + f * (tw - 1)));
    const start = (tw - w) >> 1;
    for (let c = start; c < start + w; c++) {
      const litSide = c < tw / 2;
      const colour = litSide
        ? mix(mid, light, Math.min(1, 0.55 + (r === 0 ? 0.3 : 0) - 0.3 * f))
        : mix(dark, mid, 0.25 - 0.15 * f);
      dx.push(c - (tw >> 1));
      dy.push(r - (th - 1));
      col.push(hazy(colour));
    }
  }
  return {
    dx: Int8Array.from(dx),
    dy: Int8Array.from(dy),
    col: Uint32Array.from(col),
    reach: Math.max(2, Math.round(th * 0.8)),
  };
}

/** Which of the four looks a tree gets, from the light where it stands. */
function treeVariant(lit: number, accent: number): number {
  if (accent < 0.08) return 3;
  return lit > 0.66 ? 0 : lit > 0.3 ? 1 : 2;
}

/**
 * Blits one tree: first a small blue shadow on the snow to the lower right (down and
 * away from the light), then the sprite on top of its own shadow.
 */
function drawTree(
  buf: Uint32Array,
  W: number,
  H: number,
  t: Tree,
  cam: Camera,
  k: number,
  atlas: TreeAtlas,
  attr: Float32Array,
  m: Mountain,
): void {
  const { px, py } = project(t.x, t.z, t.h, cam);
  const cx = Math.round(px * k);
  const base = Math.round(py * k);
  if (cx < 0 || cx >= W || base < 0 || base >= H + 8) return;
  const lit = litAmount(sampleAttr(attr, m, t.x, t.z, A_LIGHT), sampleAttr(attr, m, t.x, t.z, A_SHADOW));
  const s = atlas.get(t.size, treeVariant(lit, t.tone), fogAmount(t.z));
  const cast = palette.tree.cast;
  const fogK = fogAmount(t.z);
  // Small shadow: strongest by the trunk, fading with distance, two rows tall.
  for (let dy = 0; dy <= 1; dy++) {
    const y = base + dy;
    if (y < 0 || y >= H) continue;
    for (let dx = 1; dx <= s.reach; dx++) {
      const x = cx + dx;
      if (x >= W) break;
      const old = buf[y * W + x]!;
      if (old >>> 24 === 0) continue;
      const a = 0.5 * (1 - dx / (s.reach + 1)) * (dy === 0 ? 1 : 0.55) * (1 - fogK);
      const or = old & 255, og = (old >>> 8) & 255, ob = (old >>> 16) & 255;
      buf[y * W + x] =
        (old & 0xff000000) |
        (((ob + (cast[2] - ob) * a) | 0) << 16) |
        (((og + (cast[1] - og) * a) | 0) << 8) |
        ((or + (cast[0] - or) * a) | 0);
    }
  }
  for (let n = 0; n < s.col.length; n++) {
    const x = cx + s.dx[n]!;
    const y = base + s.dy[n]!;
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    buf[y * W + x] = s.col[n]!;
  }
}

/** A crest line segment, with the terrain row it belongs to. */
interface CrestSeg {
  a: CrestPoint;
  b: CrestPoint;
}

/** Crest segments bucketed by terrain row, so front ridges hide the rim of back ones. */
function bucketCrests(m: Mountain, _cam: Camera, x0: number, x1: number): CrestSeg[][] {
  const rows = m.terrain.rows;
  const buckets: CrestSeg[][] = Array.from({ length: rows - 1 }, () => []);
  for (const line of m.crests) {
    for (let n = 0; n + 1 < line.length; n++) {
      const a = line[n]!;
      const b = line[n + 1]!;
      if (a.x < x0 - 0.02 || a.x > x1 + 0.02) continue;
      buckets[Math.min(rows - 2, Math.floor(Math.min(a.z, b.z) * (rows - 1)))]!.push({ a, b });
    }
  }
  return buckets;
}

/**
 * A thin bright rim along a sunlit crest, on its lit (left) side, like a cornice catching
 * the sun. In shade the rim catches softer, reflected light.
 */
function drawCrest(
  buf: Uint32Array,
  W: number,
  H: number,
  c: CrestSeg,
  cam: Camera,
  k: number,
  attr: Float32Array,
  m: Mountain,
): void {
  const lit = litAmount(sampleAttr(attr, m, c.a.x, c.a.z, A_LIGHT), sampleAttr(attr, m, c.a.x, c.a.z, A_SHADOW));

  const p = project(c.a.x, c.a.z, c.a.h, cam);
  const q = project(c.b.x, c.b.z, c.b.h, cam);
  const n = Math.max(1, Math.ceil(Math.hypot(q.px - p.px, q.py - p.py) * k));
  const fogK = fogAmount(c.a.z);
  const alpha = (0.48 + 0.5 * lit) * (1 - fogK);
  for (let s = 0; s <= n; s++) {
    const cx = Math.round((p.px + ((q.px - p.px) * s) / n) * k);
    const cy = Math.round((p.py + ((q.py - p.py) * s) / n) * k);
    // The cool lip on the right keeps the rim legible against white snow.
    const radius = Math.max(1, Math.round(k));
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx, y = cy + dy;
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        const old = buf[y * W + x]!;
        if (old >>> 24 === 0) continue;
        const bright = dx + dy <= 0;
        const colour = bright ? palette.crest : palette.snow.shadow;
        const weight = bright ? alpha : 0.55 * (1 - fogK);
        const r = old & 255, g = (old >>> 8) & 255, b = (old >>> 16) & 255;
        buf[y * W + x] = (old & 0xff000000) |
          ((b + (colour[2] - b) * weight) << 16) |
          ((g + (colour[1] - g) * weight) << 8) |
          ((r + (colour[0] - r) * weight) | 0);
      }
    }
  }
}

/**
 * Draws one bold rock streak down the fall line: a dark brush stroke, widest and darkest
 * at its head and tapering to a point at its foot, as a loaded brush does.
 */
function drawStreak(buf: Uint32Array, W: number, H: number, s: Streak, cam: Camera, k: number): void {
  const e = 0.01;
  const a = project(s.x, s.z, s.h, cam);
  const b = project(s.x + s.dx * e, s.z + s.dz * e, s.h + s.fall * e, cam);
  let vx = b.px - a.px;
  let vy = b.py - a.py;
  const l = Math.hypot(vx, vy);
  if (l < 1e-6) return;
  vx /= l;
  vy /= l;
  const steps = Math.max(3, Math.round(s.len * k));
  const { lit, shadow } = palette.rock;
  const fogK = fogAmount(s.z);
  const base = mix(lit, shadow, 0.55 + 0.45 * s.tone);
  for (let n = 0; n < steps; n++) {
    const f = n / steps;
    // Half-width in layer px: full at the head, a point at the foot.
    const rad = Math.max(0.5, 0.5 * s.width * k * (1 - f) ** 1.1);
    const cx = a.px * k + vx * n;
    const cy = a.py * k + vy * n;
    const alpha = (0.95 - 0.25 * f) * (1 - fogK);
    for (let y = Math.floor(cy - rad); y <= Math.ceil(cy + rad); y++) {
      for (let x = Math.floor(cx - rad); x <= Math.ceil(cx + rad); x++) {
        if (x < 0 || x >= W || y < 0 || y >= H) continue;
        if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue;
        const old = buf[y * W + x]!;
        if (old >>> 24 === 0) continue;
        const or = old & 255, og = (old >>> 8) & 255, ob = (old >>> 16) & 255;
        buf[y * W + x] =
          (old & 0xff000000) |
          (((ob + (base[2] - ob) * alpha) | 0) << 16) |
          (((og + (base[1] - og) * alpha) | 0) << 8) |
          ((or + (base[0] - or) * alpha) | 0);
      }
    }
  }
}

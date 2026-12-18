import { type Mountain } from '../model/mountain';
import { project, type Camera } from './projection';
import { fogAmount, mix, palette, smoothstep, type RGB } from './palette';
import { SLOPE_K, forestDensity, plantTrees, shapeAt, type Tree } from './trees';
import { plantRock, type Streak } from './rock';

/** Light from the upper left, and a little toward the viewer. */
const LIGHT = norm([-0.7, 0.55, -0.3]);
const FLAT_LIT = LIGHT[1];

function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Attributes per grid vertex, interpolated across each triangle and shaded per pixel. */
const ATTRS = 4;
const A_LIGHT = 0; // how much the surface faces the light (raw dot product)
const A_GREEN = 1; // 0..1: valley-floor green showing through the snow
const A_FOG = 2; // 0..1: haze over distant ground
const A_CAST = 3; // 0..1: blue shadow thrown onto snow by the forest edge

/** Everything the renderer needs per grid vertex, computed once. */
function vertexAttributes(m: Mountain): Float32Array {
  const { cols, rows, heights } = m.terrain;
  const dens = new Float32Array(cols * rows);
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
      dens[k] = forestDensity(m, x, z, h, shapeAt(m, x, z));
      out[k * ATTRS + A_LIGHT] = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      // Only the lowest valley floor tints warm; everything above it is snow.
      out[k * ATTRS + A_GREEN] = 0.4 * (1 - smoothstep(0.04, 0.08, h));
      out[k * ATTRS + A_FOG] = fogAmount(z);
    }
  }
  // The forest casts a soft blue shadow onto open snow beside it, away from the light:
  // a cell is shaded when forest stands up-left of it and it is not forest itself.
  const at = (i: number, j: number) =>
    i < 0 || j >= rows ? 0 : dens[Math.min(rows - 1, Math.max(0, j)) * cols + Math.min(cols - 1, i)]!;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const casters = 0.5 * at(i - 2, j + 1) + 0.3 * at(i - 4, j + 2) + 0.2 * at(i - 6, j + 3);
      out[(j * cols + i) * ATTRS + A_CAST] = casters * (1 - Math.min(1, 1.6 * dens[j * cols + i]!));
    }
  }
  return out;
}

const c3 = (c: RGB) => [c[0], c[1], c[2]] as const;
const SNOW_L = c3(palette.snow.lit);
const SNOW_S = c3(palette.snow.shadow);
const GREEN_L = c3(palette.meadow.lit);
const GREEN_S = c3(palette.meadow.shadow);
const CAST = c3(palette.tree.cast);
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
  const rock = plantRock(m, cam.x0, cam.x1);
  const atlas = new TreeAtlas(k);
  // Back to front: each row of ground, then the rock and trees standing on it.
  for (let j = rows - 2; j >= 0; j--) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i;
      tri(a, a + 1, a + cols);
      tri(a + 1, a + cols + 1, a + cols);
    }
    for (const s of rock[j]!) drawStreak(buf, W, H, s, cam, k);
    for (const t of trees[j]!) drawTree(buf, W, H, t, cam, k, atlas);
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** Shades one pixel from interpolated attributes and returns it packed as ABGR. */
function shadePixel(light: number, green: number, fog: number, cast: number): number {
  // A steep contrast curve: crisp lit faces and crisp blue shadow, with a thin soft edge.
  let t = 0.5 + (light - FLAT_LIT) * 2.8;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const lit = t * t * (3 - 2 * t);
  let r = SNOW_S[0] + (SNOW_L[0] - SNOW_S[0]) * lit;
  let g = SNOW_S[1] + (SNOW_L[1] - SNOW_S[1]) * lit;
  let b = SNOW_S[2] + (SNOW_L[2] - SNOW_S[2]) * lit;
  if (green > 0) {
    r += (GREEN_S[0] + (GREEN_L[0] - GREEN_S[0]) * lit - r) * green;
    g += (GREEN_S[1] + (GREEN_L[1] - GREEN_S[1]) * lit - g) * green;
    b += (GREEN_S[2] + (GREEN_L[2] - GREEN_S[2]) * lit - b) * green;
  }
  if (cast > 0) {
    const c = 0.6 * cast;
    r += (CAST[0] - r) * c;
    g += (CAST[1] - g) * c;
    b += (CAST[2] - b) * c;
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
      const cast = w0 * attr[o0 + 3]! + w1 * attr[o1 + 3]! + w2 * attr[o2 + 3]!;
      buf[y * W + x] = shadePixel(light, green, fog, cast);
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

const TONES = 3;
const FOGS = 4;

/**
 * A few dozen tiny conifers, drawn once and blitted tens of thousands of times. Each is a
 * vertical dab: dark green with a lighter lit left side and a bright tip.
 */
class TreeAtlas {
  private sprites = new Map<number, Sprite>();
  constructor(private k: number) {}

  /** Picks the sprite for a tree of `size` CSS px, tone 0..1, at fog level 0..1. */
  get(size: number, tone: number, fog: number): Sprite {
    const th = Math.max(3, Math.round(size * this.k));
    const ti = Math.min(TONES - 1, Math.floor(tone * TONES));
    const fi = Math.min(FOGS - 1, Math.floor(fog * FOGS));
    const key = (th * TONES + ti) * FOGS + fi;
    let s = this.sprites.get(key);
    if (!s) {
      s = makeSprite(th, ti / (TONES - 1), fi / (FOGS - 1) * 0.9);
      this.sprites.set(key, s);
    }
    return s;
  }
}

function makeSprite(th: number, tone: number, fog: number): Sprite {
  const { light, mid, dark } = palette.tree;
  const tw = th < 5 ? 3 : th < 7 ? 4 : th < 10 ? 5 : 6;
  const dx: number[] = [];
  const dy: number[] = [];
  const col: number[] = [];
  const hazy = (c: RGB) => pack(mix(c, palette.fog, fog));
  for (let r = 0; r < th; r++) {
    const f = th > 1 ? r / (th - 1) : 0;
    // A narrow spire widening downward, like a stamped fir.
    const w = Math.max(1, Math.round(1 + f * (tw - 1)));
    const start = (tw - w) >> 1;
    for (let c = start; c < start + w; c++) {
      const litSide = c < tw / 2;
      const colour = litSide
        ? mix(mid, light, Math.min(1, 0.35 + 0.5 * tone + (r === 0 ? 0.3 : 0) - 0.25 * f))
        : mix(dark, mid, 0.1 + 0.3 * tone - 0.1 * f);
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

/**
 * Blits one tree: first a small blue shadow on the snow to the lower right (down and
 * away from the light), then the sprite on top of its own shadow.
 */
function drawTree(buf: Uint32Array, W: number, H: number, t: Tree, cam: Camera, k: number, atlas: TreeAtlas): void {
  const { px, py } = project(t.x, t.z, t.h, cam);
  const cx = Math.round(px * k);
  const base = Math.round(py * k);
  if (cx < 0 || cx >= W || base < 0 || base >= H + 8) return;
  const s = atlas.get(t.size, t.tone, fogAmount(t.z));
  const cast = palette.tree.cast;
  const fogK = fogAmount(t.z);
  // Soft shadow: strongest by the trunk, fading with distance, two rows tall.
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

/**
 * Draws one thin rock streak down the fall line: a one-pixel stroke from the top of the
 * chute, darkest at its head and fading toward its foot, as brushwork does.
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
  const steps = Math.max(2, Math.round(s.len * k));
  const { lit, shadow } = palette.rock;
  const fogK = fogAmount(s.z);
  const base = mix(shadow, lit, 0.1 + 0.4 * s.tone);
  for (let n = 0; n < steps; n++) {
    const x = Math.round(a.px * k + vx * n);
    const y = Math.round(a.py * k + vy * n);
    if (x < 0 || x >= W || y < 0 || y >= H) continue;
    const old = buf[y * W + x]!;
    if (old >>> 24 === 0) continue;
    // Dark at the head, thinning out toward the foot.
    const alpha = (0.9 - 0.55 * (n / steps)) * (1 - fogK);
    const or = old & 255, og = (old >>> 8) & 255, ob = (old >>> 16) & 255;
    buf[y * W + x] =
      (old & 0xff000000) |
      (((ob + (base[2] - ob) * alpha) | 0) << 16) |
      (((og + (base[1] - og) * alpha) | 0) << 8) |
      ((or + (base[0] - or) * alpha) | 0);
  }
}

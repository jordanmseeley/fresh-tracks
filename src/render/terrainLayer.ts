import { treeLineAt, type Mountain } from '../model/mountain';
import { MAP_ASPECT, project } from './projection';
import { css, fade, mix, palette, smoothstep, type RGB } from './palette';
import { SLOPE_K, plantTrees, type Tree } from './trees';

/** Light from the upper left, and a little toward the viewer. */
const LIGHT = norm([-0.7, 0.55, -0.3]);
const FLAT_LIT = LIGHT[1];

function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Per-cell lighting: how lit (0..1) and how steep (scaled slope). */
interface Shading {
  lit: Float32Array;
  soft: Float32Array;
  /** The ragged tree line at each cell centre. */
  treeLine: Float32Array;
  slope: Float32Array;
}

/**
 * Normals from central differences over the whole grid (not per quad), so the light
 * varies smoothly across a face instead of stepping from cell to cell.
 */
function shade(m: Mountain): Shading {
  const { cols, rows, heights } = m.terrain;
  const at = (c: number, r: number) =>
    heights[Math.min(rows - 1, Math.max(0, r)) * cols + Math.min(cols - 1, Math.max(0, c))]!;
  const n = (cols - 1) * (rows - 1);
  const lit = new Float32Array(n);
  const slope = new Float32Array(n);
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      // Slope at the cell centre, per unit of ground.
      const hx = ((at(i + 2, j) + at(i + 2, j + 1) - at(i - 1, j) - at(i - 1, j + 1)) / 6) * (cols - 1);
      const hz = ((at(i, j + 2) + at(i + 1, j + 2) - at(i, j - 1) - at(i + 1, j - 1)) / 6) * (rows - 1);
      const [nx, ny, nz] = norm([-hx * SLOPE_K, 1, -hz * SLOPE_K]);
      const dot = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
      // A strong contrast curve: clearly lit faces, clearly shadowed faces.
      lit[j * (cols - 1) + i] = smoothstep(0.1, 0.9, 0.5 + (dot - FLAT_LIT) * 1.8);
      slope[j * (cols - 1) + i] = Math.hypot(hx, hz) * SLOPE_K;
    }
  }
  // One blur pass so light varies smoothly across a face; the crest test uses the sharp one.
  const soft = new Float32Array(n);
  const w = cols - 1;
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < w; i++) {
      let sum = 0;
      let cnt = 0;
      for (let dj = -1; dj <= 1; dj++) {
        for (let di = -1; di <= 1; di++) {
          const ii = i + di;
          const jj = j + dj;
          if (ii < 0 || jj < 0 || ii >= w || jj >= rows - 1) continue;
          sum += lit[jj * w + ii]!;
          cnt++;
        }
      }
      soft[j * w + i] = sum / cnt;
    }
  }
  const treeLine = new Float32Array(n);
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < w; i++) treeLine[j * w + i] = treeLineAt(m, (i + 0.5) / (cols - 1), (j + 0.5) / (rows - 1));
  }
  return { lit, soft, treeLine, slope };
}

/** Renders terrain and trees (transparent elsewhere) at `widthPx` across the map. */
export function renderTerrainLayer(m: Mountain, widthPx: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthPx);
  canvas.height = Math.round(widthPx / MAP_ASPECT);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const unit = canvas.width / MAP_ASPECT;
  ctx.scale(unit, unit);

  const { cols, rows } = m.terrain;
  const shading = shade(m);
  const trees = plantTrees(m);
  // Back to front: each row of ground, then the trees standing on it.
  for (let j = rows - 2; j >= 0; j--) {
    for (let i = 0; i < cols - 1; i++) paintCell(ctx, m, shading, i, j, 1 / unit);
    for (const t of trees[j]!) paintTree(ctx, t);
  }
  dissolveEdges(ctx, canvas.width, canvas.height);
  return canvas;
}

/**
 * Fade the left, right and front edges to transparent, so the terrain melts into the
 * valley the painter lays behind it instead of ending in a box.
 */
function dissolveEdges(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'destination-out';
  const side = w * 0.09;
  for (const [x0, x1, from, to] of [
    [0, side, 0, side],
    [w, w - side, w, w - side],
  ] as const) {
    const g = ctx.createLinearGradient(from, 0, to, 0);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(Math.min(x0, x1), 0, side, h);
  }
  const front = ctx.createLinearGradient(0, h * 0.84, 0, h * 0.95);
  front.addColorStop(0, 'rgba(0,0,0,0)');
  front.addColorStop(1, 'rgba(0,0,0,1)');
  ctx.fillStyle = front;
  ctx.fillRect(0, h * 0.84, w, h * 0.16);
  ctx.restore();
}

/** Bilinear sample of a per-cell field at cell coordinates (cx, cz), between cell centres. */
function sampleField(f: Float32Array, w: number, rows: number, cx: number, cz: number): number {
  const fx = Math.min(w - 1, Math.max(0, cx - 0.5));
  const fz = Math.min(rows - 1, Math.max(0, cz - 0.5));
  const i = Math.min(w - 2, Math.floor(fx));
  const j = Math.min(rows - 2, Math.floor(fz));
  const tx = fx - i;
  const tz = fz - j;
  const a = f[j * w + i]! * (1 - tx) + f[j * w + i + 1]! * tx;
  const b = f[(j + 1) * w + i]! * (1 - tx) + f[(j + 1) * w + i + 1]! * tx;
  return a * (1 - tz) + b * tz;
}

/**
 * Paints one grid cell. Steep cells project tall, so they are split into finer
 * sub-quads whose colour comes from continuous light and slope fields; that keeps
 * faces and the tree line smooth instead of stepping cell by cell.
 */
function paintCell(ctx: CanvasRenderingContext2D, m: Mountain, s: Shading, i: number, j: number, px: number): void {
  const { cols, rows, heights } = m.terrain;
  const h00 = heights[j * cols + i]!;
  const h10 = heights[j * cols + i + 1]!;
  const h01 = heights[(j + 1) * cols + i]!;
  const h11 = heights[(j + 1) * cols + i + 1]!;
  const x0 = i / (cols - 1);
  const z0 = j / (rows - 1);
  const dx = 1 / (cols - 1);
  const dz = 1 / (rows - 1);
  const w = cols - 1;
  const cr = rows - 1;
  const ex = 0.6 * px;
  const ey = 0.6 * px;

  const tall = Math.max(Math.abs(h01 - h00), Math.abs(h11 - h10), Math.abs(h10 - h00), Math.abs(h11 - h01));
  const sub = tall > 0.06 ? 3 : tall > 0.025 ? 2 : 1;
  const hAt = (u: number, v: number) => (1 - v) * ((1 - u) * h00 + u * h10) + v * ((1 - u) * h01 + u * h11);

  for (let b = sub - 1; b >= 0; b--) {
    for (let a = 0; a < sub; a++) {
      const ua = a / sub;
      const ub = (a + 1) / sub;
      const va = b / sub;
      const vb = (b + 1) / sub;
      const p00 = project(x0 + dx * ua, z0 + dz * va, hAt(ua, va));
      const p10 = project(x0 + dx * ub, z0 + dz * va, hAt(ub, va));
      const p11 = project(x0 + dx * ub, z0 + dz * vb, hAt(ub, vb));
      const p01 = project(x0 + dx * ua, z0 + dz * vb, hAt(ua, vb));

      const um = (ua + ub) / 2;
      const vm = (va + vb) / 2;
      const zm = z0 + dz * vm;
      const h = hAt(um, vm);
      const lit = sampleField(s.lit, w, cr, i + um, j + vm);
      const soft = sampleField(s.soft, w, cr, i + um, j + vm);
      const slope = sampleField(s.slope, w, cr, i + um, j + vm);
      // A ridge crest: a lit spot whose neighbour away from the light has fallen into shadow.
      const away = sampleField(s.lit, w, cr, i + um + 1, j + vm);
      const crest = smoothstep(0.25, 0.6, lit - away) * smoothstep(0.55, 0.85, lit);

      const treeLine = sampleField(s.treeLine, w, cr, i + um, j + vm);
      let colour = surface(m, h, treeLine, slope, soft);
      // Crests only read above the trees; on forested ground the light just rolls over.
      colour = mix(colour, palette.crest, 0.85 * crest * smoothstep(treeLine - 0.02, treeLine + 0.03, h));
      colour = fade(colour, zm);

      const fill = css(colour);
      ctx.fillStyle = fill;
      ctx.beginPath();
      // Grown by a hair on the sides and far edge: nearer quads are drawn later and cover
      // the overlap, and no anti-aliasing seam shows between neighbours.
      ctx.moveTo(p00.px - ex, p00.py);
      ctx.lineTo(p10.px + ex, p10.py);
      ctx.lineTo(p11.px + ex, p11.py - ey);
      ctx.lineTo(p01.px - ex, p01.py - ey);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * Ground colour. Meadow low down, forest under the (ragged) tree line. Above it, rock
 * where the face is too steep to hold snow, and snow on everything gentler.
 */
function surface(m: Mountain, h: number, treeLine: number, slope: number, lit: number): RGB {
  const pick = (c: { lit: RGB; shadow: RGB }) => mix(c.shadow, c.lit, lit);
  const forest = 1 - smoothstep(treeLine - 0.03, treeLine + 0.015, h);
  let c = mix(pick(palette.rock), pick(palette.forest), forest);
  c = mix(c, pick(palette.meadow), 1 - smoothstep(0.07, 0.15, h));
  // Snow starts just above the tree line and is stripped from steep faces.
  const snowLine = treeLine + (m.snowLine - m.treeLine);
  const gentle = 1 - smoothstep(1.2, 2.0, slope);
  return mix(c, pick(palette.snow), smoothstep(treeLine, snowLine, h) * gentle);
}

/** A stamped conifer: three stacked tiers, lit on the left, in shadow on the right. */
function paintTree(ctx: CanvasRenderingContext2D, t: Tree): void {
  const { px, py } = project(t.x, t.z, t.h);
  const { light, mid, dark, trunk } = palette.tree;
  const base = mix(mid, light, t.tone * 0.6);
  const lit = fade(mix(base, light, 0.5), t.z);
  const shadow = fade(mix(dark, base, 0.3), t.z);
  const trunkColour = fade(trunk, t.z);
  const s = t.size;
  const width = s * 0.5;

  ctx.fillStyle = css(trunkColour);
  ctx.fillRect(px - s * 0.04, py - s * 0.14, s * 0.08, s * 0.14);
  for (let tier = 0; tier < 3; tier++) {
    const bottom = py - s * (0.1 + tier * 0.27);
    const apex = bottom - s * 0.42;
    const half = (width / 2) * (1 - 0.22 * tier);
    ctx.fillStyle = css(lit);
    ctx.beginPath();
    ctx.moveTo(px - half, bottom);
    ctx.lineTo(px, apex);
    ctx.lineTo(px, bottom);
    ctx.fill();
    ctx.fillStyle = css(shadow);
    ctx.beginPath();
    ctx.moveTo(px, bottom);
    ctx.lineTo(px, apex);
    ctx.lineTo(px + half, bottom);
    ctx.fill();
  }
}

import type { Mountain } from '../model/mountain';
import { MAP_ASPECT, project } from './projection';
import { css, fade, mix, palette, smoothstep, type RGB } from './palette';
import { SLOPE_K, plantTrees, type Tree } from './trees';

/** Light from the upper left and a little toward the viewer. */
const LIGHT = norm([-0.55, 0.7, -0.45]);
const FLAT_LIT = LIGHT[1];
/** Shading steps: a hand-painted, slightly banded look rather than a smooth gradient. */
const BANDS = 14;

function norm(v: [number, number, number]): [number, number, number] {
  const l = Math.hypot(v[0], v[1], v[2]);
  return [v[0] / l, v[1] / l, v[2] / l];
}

/** Renders terrain and trees (transparent elsewhere) at `widthPx` across the map. */
export function renderTerrainLayer(m: Mountain, widthPx: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(widthPx);
  canvas.height = Math.round(widthPx / MAP_ASPECT);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  ctx.scale(canvas.width / MAP_ASPECT, canvas.width / MAP_ASPECT);
  ctx.lineJoin = 'round';
  // Hairline strokes in the fill colour hide anti-aliasing seams between quads.
  ctx.lineWidth = 1.2 / (canvas.width / MAP_ASPECT);

  const { cols, rows } = m.terrain;
  const trees = plantTrees(m);
  // Back to front: each row of ground, then the trees standing on it.
  for (let j = rows - 2; j >= 0; j--) {
    for (let i = 0; i < cols - 1; i++) paintCell(ctx, m, i, j);
    for (const t of trees[j]!) paintTree(ctx, t);
  }
  return canvas;
}

function paintCell(ctx: CanvasRenderingContext2D, m: Mountain, i: number, j: number): void {
  const { cols, rows, heights } = m.terrain;
  const h00 = heights[j * cols + i]!;
  const h10 = heights[j * cols + i + 1]!;
  const h01 = heights[(j + 1) * cols + i]!;
  const h11 = heights[(j + 1) * cols + i + 1]!;
  const x0 = i / (cols - 1);
  const x1 = (i + 1) / (cols - 1);
  const z0 = j / (rows - 1);
  const z1 = (j + 1) / (rows - 1);

  const p00 = project(x0, z0, h00);
  const p10 = project(x1, z0, h10);
  const p11 = project(x1, z1, h11);
  const p01 = project(x0, z1, h01);

  // Slope per unit of ground, then the surface normal against the light.
  const hx = ((h10 + h11 - h00 - h01) / 2) * (cols - 1);
  const hz = ((h01 + h11 - h00 - h10) / 2) * (rows - 1);
  const [nx, ny, nz] = norm([-hx * SLOPE_K, 1, -hz * SLOPE_K]);
  const dot = nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2];
  const lit = Math.min(1, Math.max(0, 0.5 + (dot - FLAT_LIT) * 1.9));
  const shade = Math.round(lit * BANDS) / BANDS;

  const h = (h00 + h10 + h01 + h11) / 4;
  const slope = Math.hypot(hx, hz) * SLOPE_K;
  const colour = fade(surface(m, h, slope, shade), (z0 + z1) / 2);

  const fill = css(colour);
  ctx.fillStyle = fill;
  ctx.strokeStyle = fill;
  ctx.beginPath();
  ctx.moveTo(p00.px, p00.py);
  ctx.lineTo(p10.px, p10.py);
  ctx.lineTo(p11.px, p11.py);
  ctx.lineTo(p01.px, p01.py);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  if (j === 0) {
    // A skirt below the front edge so the map has a solid bottom.
    ctx.beginPath();
    ctx.moveTo(p00.px, p00.py);
    ctx.lineTo(p10.px, p10.py);
    ctx.lineTo(p10.px, 1);
    ctx.lineTo(p00.px, 1);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
}

/** Ground colour: meadow low down, forest under the tree line, bare rock, then snow. */
function surface(m: Mountain, h: number, slope: number, shade: number): RGB {
  const pick = (s: { lit: RGB; shadow: RGB }) => mix(s.shadow, s.lit, shade);
  let c = pick(palette.rock);
  c = mix(c, pick(palette.forest), 1 - smoothstep(m.treeLine - 0.04, m.treeLine + 0.02, h));
  c = mix(c, pick(palette.meadow), 1 - smoothstep(0.07, 0.15, h));
  // Steep faces shed snow.
  const snow = smoothstep(m.snowLine - 0.04, m.snowLine + 0.03, h) * (1 - 0.6 * smoothstep(0.7, 1.5, slope));
  return mix(c, pick(palette.snow), snow);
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

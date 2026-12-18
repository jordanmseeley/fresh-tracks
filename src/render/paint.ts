import type { Mountain } from '../model/mountain';
import { createRng } from '../model/rng';
import { MAP_ASPECT, fit, project } from './projection';
import { css, palette } from './palette';
import { renderTerrainLayer } from './terrainLayer';

/** Widest terrain layer we cache, in device pixels. */
const MAX_LAYER_PX = 1800;

/** The expensive part (terrain and trees) is cached per mountain; resizes just re-composite. */
const layers = new WeakMap<Mountain, HTMLCanvasElement>();

function layerFor(m: Mountain, neededPx: number): HTMLCanvasElement {
  const want = Math.min(MAX_LAYER_PX, Math.ceil(neededPx));
  let layer = layers.get(m);
  if (!layer || layer.width < want) {
    layer = renderTerrainLayer(m, want);
    layers.set(m, layer);
  }
  return layer;
}

/** Paints a mountain onto a canvas: sky, a faint far range, then the cached terrain. */
export function paint(canvas: HTMLCanvasElement, mountain: Mountain): void {
  const dpr = window.devicePixelRatio || 1;
  const { clientWidth: w, clientHeight: h } = canvas;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, css(palette.skyTop));
  sky.addColorStop(1, css(palette.skyHorizon));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  // Portrait screens crop the sides, centred on the peaks.
  const focus = mountain.peaks.reduce((sum, p) => sum + project(p.x, p.z, p.h).px, 0) / mountain.peaks.length;
  const { scale, ox, oy } = fit(w, h, focus);
  paintFarRange(ctx, mountain, { w, h, scale, ox, oy });
  paintValley(ctx, w, h, oy, scale);

  const layer = layerFor(mountain, MAP_ASPECT * scale * dpr);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(layer, ox, oy, MAP_ASPECT * scale, scale);
}

/**
 * Valley ground behind the terrain: hazy where it meets the far range, deepening to
 * forest green toward the viewer. The terrain's edges dissolve into this.
 */
function paintValley(ctx: CanvasRenderingContext2D, w: number, h: number, oy: number, scale: number): void {
  const top = oy + 0.45 * scale;
  const bottom = oy + 0.95 * scale;
  const [fr, fg, fb] = palette.fog;
  const [vr, vg, vb] = palette.valley;
  const g = ctx.createLinearGradient(0, top, 0, bottom);
  g.addColorStop(0, `rgba(${fr},${fg},${fb},0)`);
  g.addColorStop(0.5, `rgba(${fr},${fg},${fb},0.7)`);
  g.addColorStop(1, `rgb(${vr},${vg},${vb})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, top, w, bottom - top);
  ctx.fillStyle = css(palette.valley);
  ctx.fillRect(0, bottom - 1, w, Math.max(0, h - bottom) + 1);
}

/** A faint, pale silhouette behind the mountain, running right across the viewport. */
function paintFarRange(
  ctx: CanvasRenderingContext2D,
  m: Mountain,
  v: { w: number; h: number; scale: number; ox: number; oy: number },
): void {
  const rng = createRng(`${m.seed}:far`);
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const x0 = -v.ox / v.scale - 0.05;
  const x1 = (v.w - v.ox) / v.scale + 0.05;
  const bottom = 0.62;

  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.scale, v.scale);
  // Dissolves into haze below the ridgeline rather than ending in a hard edge.
  const [r, g, b] = palette.farRange;
  const haze = ctx.createLinearGradient(0, 0.2, 0, bottom);
  haze.addColorStop(0, `rgba(${r},${g},${b},1)`);
  haze.addColorStop(1, `rgba(${r},${g},${b},0)`);
  ctx.fillStyle = haze;
  ctx.beginPath();
  ctx.moveTo(x0, bottom);
  for (let x = x0; x <= x1; x += 0.02) {
    // 1 - |sin| gives pointed crests, like distant ridgelines.
    const y = 0.31 - 0.1 * (1 - Math.abs(Math.sin(x * 4.5 + p1))) - 0.04 * (1 - Math.abs(Math.sin(x * 12 + p2)));
    ctx.lineTo(x, y);
  }
  ctx.lineTo(x1, bottom);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

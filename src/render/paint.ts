import type { Mountain } from '../model/mountain';
import { createRng } from '../model/rng';
import { fit } from './projection';
import { css, palette } from './palette';
import { renderTerrainLayer } from './terrainLayer';

/** Widest terrain layer we cache, in device pixels. */
const MAX_LAYER_PX = 1300;
const MAX_LAYER_UNIT = 900;

/** The expensive part (terrain and trees) is cached per mountain; resizes just re-composite. */
const layers = new WeakMap<Mountain, { canvas: HTMLCanvasElement; aspect: number }>();

function layerFor(m: Mountain, aspect: number, neededUnit: number): HTMLCanvasElement {
  const unit = Math.min(MAX_LAYER_UNIT, MAX_LAYER_PX / aspect, Math.ceil(neededUnit));
  const have = layers.get(m);
  if (have && have.aspect === aspect && have.canvas.height >= unit - 1) return have.canvas;
  const canvas = renderTerrainLayer(m, unit * aspect, aspect);
  layers.set(m, { canvas, aspect });
  return canvas;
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

  // The horizon sits high, with a pale haze band under it.
  const horizonY = Math.max(0.2 * h, (h - Math.min(w / 0.8, h)) / 2 + 0.38 * Math.min(w / 0.8, h));
  const sky = ctx.createLinearGradient(0, 0, 0, horizonY);
  sky.addColorStop(0, css(palette.skyTop));
  sky.addColorStop(1, css(palette.skyHorizon));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  const { scale, ox, oy, aspect } = fit(w, h);
  paintFarRange(ctx, mountain, { w, h, scale, ox, oy });
  paintValley(ctx, w, h, oy, scale);

  const layer = layerFor(mountain, aspect, scale * dpr);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(layer, ox, oy, aspect * scale, scale);
}

/**
 * Valley ground behind the terrain: hazy where it meets the far range, deepening to
 * forest green toward the viewer. The terrain's edges dissolve into this.
 */
function paintValley(ctx: CanvasRenderingContext2D, w: number, h: number, oy: number, scale: number): void {
  const top = oy + 0.4 * scale;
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

/** Two pale ranges behind the mountain, fading into blue haze toward the horizon. */
function paintFarRange(
  ctx: CanvasRenderingContext2D,
  m: Mountain,
  v: { w: number; h: number; scale: number; ox: number; oy: number },
): void {
  const rng = createRng(`${m.seed}:far`);
  const x0 = -v.ox / v.scale - 0.05;
  const x1 = (v.w - v.ox) / v.scale + 0.05;
  const bottom = 0.5;

  ctx.save();
  ctx.translate(v.ox, v.oy);
  ctx.scale(v.scale, v.scale);
  // [crest height, amplitude, alpha]: the further range is higher and paler.
  for (const [crest, amp, alpha] of [[0.17, 0.07, 0.55], [0.25, 0.06, 0.8]] as const) {
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const [r, g, b] = palette.farRange;
    const haze = ctx.createLinearGradient(0, crest - amp, 0, bottom);
    haze.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
    haze.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = haze;
    ctx.beginPath();
    ctx.moveTo(x0, bottom);
    for (let x = x0; x <= x1; x += 0.015) {
      // 1 - |sin| gives pointed crests, like distant ridgelines.
      const y = crest - amp * (1 - Math.abs(Math.sin(x * 4.2 + p1))) - 0.35 * amp * (1 - Math.abs(Math.sin(x * 11 + p2)));
      ctx.lineTo(x, y);
    }
    ctx.lineTo(x1, bottom);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

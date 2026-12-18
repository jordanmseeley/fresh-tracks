import type { Mountain } from '../model/mountain';
import { createRng } from '../model/rng';
import { fit, type Camera } from './projection';
import { css, palette } from './palette';
import { renderTerrainLayer } from './terrainLayer';

/** Most layer pixels we rasterise: keeps first paint quick on phones with dense screens. */
const MAX_LAYER_PIXELS = 1_300_000;

/** The expensive part (terrain, trees, rock) is cached per mountain and size. */
const layers = new WeakMap<Mountain, { canvas: HTMLCanvasElement; key: string }>();

function layerFor(m: Mountain, cam: Camera, dpr: number): HTMLCanvasElement {
  const k = Math.min(dpr, Math.sqrt(MAX_LAYER_PIXELS / (cam.w * cam.h)));
  const key = `${cam.w}x${cam.h}@${k.toFixed(3)}`;
  const have = layers.get(m);
  if (have && have.key === key) return have.canvas;
  const canvas = renderTerrainLayer(m, cam, k);
  layers.set(m, { canvas, key });
  return canvas;
}

/**
 * Paints a mountain onto a canvas: a strip of sky with a faint far range at the top,
 * then terrain that fills the rest of the frame edge to edge.
 */
export function paint(canvas: HTMLCanvasElement, mountain: Mountain): void {
  const dpr = window.devicePixelRatio || 1;
  const { clientWidth: w, clientHeight: h } = canvas;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  const cam = fit(w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, cam.horizon);
  sky.addColorStop(0, css(palette.skyTop));
  sky.addColorStop(1, css(palette.skyHorizon));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, cam.horizon + 2);

  paintFarRange(ctx, mountain, cam);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(layerFor(mountain, cam, dpr), 0, 0, w, h);
}

/** Two pale ranges just behind the far edge, fading into blue haze at the horizon. */
function paintFarRange(ctx: CanvasRenderingContext2D, m: Mountain, cam: Camera): void {
  const rng = createRng(`${m.seed}:far`);
  const base = cam.horizon + 4;
  // [crest height, amplitude, alpha] in px: the further range is higher and paler.
  for (const [crest, amp, alpha] of [[0.55, 0.3, 0.5], [0.8, 0.22, 0.8]] as const) {
    const p1 = rng() * Math.PI * 2;
    const p2 = rng() * Math.PI * 2;
    const [r, g, b] = palette.farRange;
    ctx.fillStyle = `rgba(${r},${g},${b},${alpha})`;
    ctx.beginPath();
    ctx.moveTo(0, base);
    for (let x = 0; x <= cam.w; x += 6) {
      const u = x / cam.w;
      // 1 - |sin| gives pointed crests, like distant ridgelines.
      const y = base - cam.horizon * (crest - amp * (1 - Math.abs(Math.sin(u * 4.2 + p1))) - 0.3 * amp * (1 - Math.abs(Math.sin(u * 11 + p2))) - 0.45);
      ctx.lineTo(x, y);
    }
    ctx.lineTo(cam.w, base);
    ctx.closePath();
    ctx.fill();
  }
}

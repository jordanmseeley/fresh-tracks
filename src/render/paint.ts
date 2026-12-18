import type { Mountain } from '../model/mountain';

/** Paints a mountain onto a canvas. For now, just the sky. */
export function paint(canvas: HTMLCanvasElement, _mountain: Mountain): void {
  const dpr = window.devicePixelRatio || 1;
  const { clientWidth: w, clientHeight: h } = canvas;
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#8fbfe0');
  sky.addColorStop(1, '#e8f1f7');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);
}

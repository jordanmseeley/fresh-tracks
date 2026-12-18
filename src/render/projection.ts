/**
 * The high aerial camera. Pure maths, no canvas.
 *
 * The world is the ground square x, z in [0, 1] (x left to right, z front to back) with
 * elevation h in [0, 1]. It is deliberately bigger than any screen shows: the massif sits
 * in the back centre, with foothills and valley floor reaching the front and both sides.
 * The camera frames a crop of it, so terrain never ends inside the frame.
 */

/** Share of the screen height the sky may take, at most (the strip above the far ground). */
export const MAX_SKY = 0.25;
/** Screen height the whole ground depth spans, as a share of screen height. */
const DEPTH = 0.85;
/** Screen height a full-height summit rises, as a share of screen height. */
const RISE = 0.24;
/** The front edge sits a little below the screen so the front row is never visible. */
const FRONT = 1.05;

export interface Camera {
  /** Screen size in CSS px. */
  w: number;
  h: number;
  /** Visible slice of the world in x: [x0, x1], centred on the massif. */
  x0: number;
  x1: number;
  /** Screen y of the far edge of the ground at sea level. The sky is the strip above it. */
  horizon: number;
}

/**
 * Frames the world for a screen of any shape. Wide screens see all of x; upright phones
 * see a central slice, stretched taller, so the massif still fills the screen.
 */
export function fit(viewW: number, viewH: number): Camera {
  const aspect = viewW / viewH;
  const half = Math.min(0.5, 0.3 + 0.2 * Math.min(1, Math.max(0, (aspect - 0.46) / 1.14)));
  return { w: viewW, h: viewH, x0: 0.5 - half, x1: 0.5 + half, horizon: (FRONT - DEPTH) * viewH };
}

export interface Point {
  px: number;
  py: number;
}

/** Ground (x, z) at elevation h to screen pixels. Ground recedes upward; height lifts. */
export function project(x: number, z: number, h: number, cam: Camera): Point {
  return {
    px: ((x - cam.x0) / (cam.x1 - cam.x0)) * cam.w,
    py: cam.h * (FRONT - DEPTH * z - RISE * h),
  };
}

/** Pixels per ground unit across the screen: how big things (trees) are drawn. */
export function pixelsPerUnit(cam: Camera): number {
  return cam.w / (cam.x1 - cam.x0);
}

/** Size of things (trees) at depth z, relative to the front: a touch smaller far away. */
export function depthScale(z: number): number {
  return 1 - 0.3 * z;
}

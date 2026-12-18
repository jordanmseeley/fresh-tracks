/**
 * The oblique panoramic view. Pure maths, no canvas.
 *
 * Map units: the landscape is MAP_ASPECT wide by 1 tall. Ground (x, z) and elevation
 * h (all 0..1) project to map units (px, py); `fit` then places that map inside a
 * viewport of any shape.
 */
export const MAP_ASPECT = 1.5;

/** How much the far edge narrows relative to the front (a gentle perspective). */
const TAPER = 0.18;
/**
 * A high aerial camera, roughly 35° down: ground depth takes most of the vertical room
 * and elevation only a little, so faces and bowls come toward the viewer.
 */
const DEPTH = 0.56;
const RISE = 0.28;
const FRONT_Y = 0.97;
/** Portrait screens use a narrower map so the whole massif stays in view. */
export const PORTRAIT_ASPECT = 0.8;

export interface Point {
  px: number;
  py: number;
}

/** Ground recedes upward as z grows, and elevation lifts the point. */
export function project(x: number, z: number, h: number, aspect = MAP_ASPECT): Point {
  return {
    px: (aspect / 2) * (1 + (2 * x - 1) * (1 - TAPER * z)),
    py: FRONT_Y - DEPTH * z - RISE * h,
  };
}

/** Size of things (trees, later houses) at depth z, relative to the front. */
export function depthScale(z: number): number {
  return 1 - TAPER * z;
}

export interface Fit {
  /** Canvas pixels (CSS) per map unit. */
  scale: number;
  /** Where the map's top-left corner lands on the canvas. */
  ox: number;
  oy: number;
  /** Width of the map in map units for this screen. */
  aspect: number;
}

/** Landscape screens get the wide map; upright phones get a narrower one. */
export function aspectFor(viewW: number, viewH: number): number {
  return viewH > viewW ? Math.min(MAP_ASPECT, Math.max(PORTRAIT_ASPECT, (1.35 * viewW) / viewH)) : MAP_ASPECT;
}

/**
 * Contain, never crop: the whole massif is always in view, centred, and the sky and
 * valley fill the rest. Upright phones use a narrower map so it still fills the screen.
 */
export function fit(viewW: number, viewH: number): Fit {
  const aspect = aspectFor(viewW, viewH);
  const scale = Math.min(viewW / aspect, viewH);
  // Upright phones sit the map low, so sky fills the spare room rather than flat ground.
  const oy = ((viewH - scale) / 2) * (viewH > viewW ? 1.5 : 1);
  return { scale, aspect, ox: (viewW - aspect * scale) / 2, oy };
}

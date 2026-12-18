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
/** Vertical room for ground depth and for full elevation, in map units. */
const DEPTH = 0.36;
const RISE = 0.57;
const FRONT_Y = 0.94;

export interface Point {
  px: number;
  py: number;
}

/** Ground recedes upward as z grows, and elevation lifts the point. */
export function project(x: number, z: number, h: number): Point {
  return {
    px: (MAP_ASPECT / 2) * (1 + (2 * x - 1) * (1 - TAPER * z)),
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
}

/**
 * Landscape screens: contain, not crop; the whole map fits, centred, and the sky and
 * valley fill the rest. Portrait screens: the map's height fills the screen and the
 * sides are cropped, centred on `focusX` (a map x, e.g. the middle of the peaks).
 */
export function fit(viewW: number, viewH: number, focusX = MAP_ASPECT / 2): Fit {
  if (viewH > viewW) {
    const scale = viewH;
    const mapW = MAP_ASPECT * scale;
    // Never slide the map so far that its edge shows inside the screen.
    const ox = Math.min(0, Math.max(viewW - mapW, viewW / 2 - focusX * scale));
    return { scale, ox, oy: 0 };
  }
  const scale = Math.min(viewW / MAP_ASPECT, viewH);
  return {
    scale,
    ox: (viewW - MAP_ASPECT * scale) / 2,
    oy: (viewH - scale) / 2,
  };
}

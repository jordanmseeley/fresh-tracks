/** Every colour the painter uses, in one place so it can be tuned together. */
export type RGB = readonly [number, number, number];

export const palette = {
  skyTop: [118, 172, 214] as RGB,
  skyHorizon: [240, 232, 218] as RGB,
  /** Distant things fade toward this. */
  fog: [214, 226, 238] as RGB,
  farRange: [186, 205, 226] as RGB,

  // Each surface has a lit and a shadow colour; slope against the light blends them.
  snow: { lit: [255, 252, 244] as RGB, shadow: [148, 170, 216] as RGB },
  rock: { lit: [200, 172, 150] as RGB, shadow: [98, 100, 142] as RGB },
  forest: { lit: [96, 146, 100] as RGB, shadow: [38, 80, 94] as RGB },
  meadow: { lit: [190, 204, 142] as RGB, shadow: [104, 144, 124] as RGB },

  tree: {
    light: [78, 144, 98] as RGB,
    mid: [44, 104, 84] as RGB,
    dark: [24, 66, 72] as RGB,
    trunk: [74, 50, 46] as RGB,
  },
};

export function mix(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

export function css(c: RGB): string {
  return `rgb(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])})`;
}

export function smoothstep(a: number, b: number, v: number): number {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** Atmospheric fade: the further back (z), the closer to the fog colour. */
export function fade(c: RGB, z: number): RGB {
  return mix(c, palette.fog, 0.5 * z ** 1.3);
}

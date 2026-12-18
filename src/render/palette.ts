/** Every colour the painter uses, in one place so it can be tuned together. */
export type RGB = readonly [number, number, number];

export const palette = {
  skyTop: [104, 160, 214] as RGB,
  skyHorizon: [226, 238, 248] as RGB,
  /** Distant things fade toward this. */
  fog: [196, 218, 240] as RGB,
  farRange: [160, 190, 224] as RGB,

  /** The valley floor the map fades into at its sides and front. */
  valley: [104, 146, 96] as RGB,

  // Each surface has a lit and a shadow colour; slope against the light blends them.
  snow: { lit: [252, 254, 255] as RGB, shadow: [118, 168, 222] as RGB },
  rock: { lit: [86, 104, 140] as RGB, shadow: [34, 50, 92] as RGB },
  forest: { lit: [84, 138, 98] as RGB, shadow: [30, 72, 92] as RGB },
  meadow: { lit: [168, 200, 126] as RGB, shadow: [84, 138, 112] as RGB },
  /** Along a lit ridge crest. */
  crest: [255, 255, 255] as RGB,

  tree: {
    light: [72, 156, 112] as RGB,
    mid: [44, 112, 92] as RGB,
    dark: [20, 70, 84] as RGB,
    /** The small blue cast shadow a tree throws on snow. */
    cast: [92, 132, 196] as RGB,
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
  return mix(c, palette.fog, fogAmount(z));
}

/** How much haze lies over ground at depth z (0 front, 1 back). */
export function fogAmount(z: number): number {
  return 0.7 * z ** 1.25;
}

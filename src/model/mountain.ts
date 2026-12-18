/**
 * The mountain model: pure data, no DOM, no canvas. The renderer paints whatever
 * this describes, so a different painter (an AI image model, say) can replace the
 * renderer later without touching generation, naming or share links.
 *
 * Milestone 1 grows this type: terrain, peaks, runs, lifts, village, names.
 */
export interface Mountain {
  seed: string;
}

export function generateMountain(seed: string): Mountain {
  return { seed };
}

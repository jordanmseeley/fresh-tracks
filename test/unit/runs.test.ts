import { test, expect } from 'vitest';
import { landscape } from '../../src/landscape';
import { generateRuns } from '../../src/runs';

test('Twin Summits routes are reproducible, ordered and mostly downhill across 200 mountains', () => {
  const seeds = [
    'bluebird',
    'aspen',
    'cornice',
    'eggbeater',
    'dawnpatrol',
    'faceshot',
    ...Array.from({ length: 194 }, (_, i) => 'trial' + i),
  ];
  for (const seed of seeds) {
    const m = landscape(seed);
    const runs = generateRuns(m, seed);
    expect(new Set(runs.map((r) => r.id)).size).toBe(8);
    expect(new Set(runs.map((r) => r.name)).size).toBe(8);
    if (seed === 'bluebird') expect(generateRuns(m, seed)).toEqual(runs);
    expect(runs.map((r) => r.difficulty)).toEqual(expect.arrayContaining(['green', 'blue', 'black']));
    for (const side of [-1, 1]) {
      const group = runs.filter((r) => r.side === side).sort((a, b) => a.lane - b.lane);
      expect(group.length).toBe(4);
      for (const [n, r] of group.entries()) {
        expect(r.route[0].x).toBe(side < 0 ? m.left : m.right);
        expect(Math.abs(r.route.at(-1)!.x - m.base)).toBeLessThan(0.05);
        expect(r.pitch).toBeGreaterThan(0);
        const inside = r.route.slice(1, -1);
        expect(
          inside.every((p, i) => side * (p.x - m.base) > 0 && (!n || p.x > group[n - 1].route[i + 1].x)),
          seed,
        ).toBe(true);
        const rises = r.route
          .slice(1)
          .map((p, i) => p.h - r.route[i].h)
          .filter((d) => d > 0);
        expect(rises.length / (r.route.length - 1), seed).toBeLessThan(0.2);
        expect(
          rises.reduce((a, b) => a + b, 0),
          seed,
        ).toBeLessThan(0.06);
      }
    }
  }
}, 90000);

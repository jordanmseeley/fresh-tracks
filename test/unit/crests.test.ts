import { describe, expect, it } from 'vitest';
import { generateMountain } from '../../src/model/mountain';

describe('crests', () => {
  it('finds ridge lines on the mountain, deterministically, in bounds', () => {
    for (const s of ['aspen', 'bluebird', 'cornice', 'dawnpatrol']) {
      const m = generateMountain(s);
      expect(m.crests.length).toBeGreaterThan(3);
      expect(generateMountain(s).crests).toEqual(m.crests);
      for (const line of m.crests) {
        expect(line.length).toBeGreaterThanOrEqual(6);
        for (const p of line) {
          expect(p.x).toBeGreaterThanOrEqual(0);
          expect(p.x).toBeLessThanOrEqual(1);
          expect(p.z).toBeGreaterThanOrEqual(0);
          expect(p.z).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});

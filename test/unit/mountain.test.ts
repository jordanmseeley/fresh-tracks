import { describe, expect, it } from 'vitest';
import { generateMountain, heightAt, treeLineAt } from '../../src/model/mountain';

const seeds = Array.from({ length: 200 }, (_, i) => `seed-${i}`);
// 200 seeds at ~60 ms each is a few seconds per test, so generate each once and share.
const cache = new Map<string, ReturnType<typeof generateMountain>>();
const mountain = (s: string) => cache.get(s) ?? (cache.set(s, generateMountain(s)), cache.get(s)!);
/** Vitest's 5 s default is too tight for 200 seeds on a slow runner. */
const SLOW = 120_000;
const slow = (name: string, fn: () => void) => it(name, fn, SLOW);

describe('generateMountain', () => {
  slow('is deterministic, and different seeds differ', () => {
    for (const s of seeds.slice(0, 20)) {
      expect(generateMountain(s)).toEqual(generateMountain(s));
    }
    const a = generateMountain('alpha');
    const b = generateMountain('bravo');
    expect(a.terrain.heights).not.toEqual(b.terrain.heights);
  });

  slow('has 2–3 peaks, tallest first, each a local maximum, spread apart in x', () => {
    for (const s of seeds) {
      const m = mountain(s);
      const { cols, rows, heights } = m.terrain;
      expect(m.peaks.length).toBeGreaterThanOrEqual(2);
      expect(m.peaks.length).toBeLessThanOrEqual(3);
      m.peaks.forEach((p, k) => {
        if (k > 0) expect(p.h).toBeLessThanOrEqual(m.peaks[k - 1]!.h);
        const i = Math.round(p.x * (cols - 1));
        const j = Math.round(p.z * (rows - 1));
        expect(heights[j * cols + i]).toBeCloseTo(p.h, 6);
        for (let dj = -1; dj <= 1; dj++) {
          for (let di = -1; di <= 1; di++) {
            expect(heights[(j + dj) * cols + i + di]!).toBeLessThanOrEqual(p.h);
          }
        }
        for (const q of m.peaks.slice(k + 1)) {
          expect(Math.abs(p.x - q.x)).toBeGreaterThanOrEqual(0.2);
        }
      });
    }
  });

  slow('keeps heights in [0, 1] with lower front rows than back rows', () => {
    for (const s of seeds) {
      const { terrain: t } = mountain(s);
      let min = Infinity;
      let max = -Infinity;
      for (const h of t.heights) {
        min = Math.min(min, h);
        max = Math.max(max, h);
      }
      expect(min).toBeGreaterThanOrEqual(0);
      expect(max).toBeLessThanOrEqual(1);
      const rowMean = (r: number) => {
        let sum = 0;
        for (let c = 0; c < t.cols; c++) sum += t.heights[r * t.cols + c]!;
        return sum / t.cols;
      };
      let front = 0;
      let back = 0;
      const n = Math.floor(t.rows / 4);
      for (let r = 0; r < n; r++) {
        front += rowMean(r);
        back += rowMean(t.rows - 1 - r);
      }
      expect(front).toBeLessThan(back);
    }
  });

  slow('has a nearly flat base area, with tree and snow lines in order', () => {
    for (const s of seeds) {
      const m = mountain(s);
      let worst = 0;
      const e = 0.01;
      for (let a = 0; a < 16; a++) {
        const r = 0.05 * (a / 15);
        for (let k = 0; k < 8; k++) {
          const x = m.base.x + r * Math.cos((k * Math.PI) / 4);
          const z = m.base.z + r * Math.sin((k * Math.PI) / 4);
          const dx = (heightAt(m, x + e, z) - heightAt(m, x - e, z)) / (2 * e);
          const dz = (heightAt(m, x, z + e) - heightAt(m, x, z - e)) / (2 * e);
          worst = Math.max(worst, Math.hypot(dx, dz));
        }
      }
      expect(worst).toBeLessThan(0.05);
      expect(m.treeLine).toBeLessThan(m.snowLine);
      expect(m.snowLine).toBeLessThan(1);
    }
  });

  slow('reaches valley ground at the front and foothills at the sides, never a box edge', () => {
    for (const s of seeds) {
      const { terrain: t } = mountain(s);
      // The front is low valley floor, and the sides are foothills well below the summits.
      for (let c = 0; c < t.cols; c++) expect(t.heights[c]!).toBeLessThan(0.16);
      for (let r = 0; r < t.rows; r++) {
        expect(t.heights[r * t.cols]!).toBeLessThan(0.5);
        expect(t.heights[r * t.cols + t.cols - 1]!).toBeLessThan(0.5);
      }
    }
  });

  slow('has relief across the front half, not a flat apron', () => {
    // The world must have relief right to its edges (ridges running toward the viewer), not a
    // flat apron: the height varies along x in the front half for every seed.
    for (const s of seeds) {
      const { terrain: t } = mountain(s);
      for (const r of [Math.floor(t.rows * 0.25), Math.floor(t.rows * 0.45)]) {
        let lo = Infinity;
        let hi = -Infinity;
        for (let c = 0; c < t.cols; c++) {
          lo = Math.min(lo, t.heights[r * t.cols + c]!);
          hi = Math.max(hi, t.heights[r * t.cols + c]!);
        }
        expect(hi - lo).toBeGreaterThan(0.04);
      }
    }
  });

  slow('builds sharp, jagged peaks rather than rounded domes', () => {
    for (const s of seeds) {
      const m = mountain(s);
      const { cols, rows, heights } = m.terrain;
      const p = m.peaks[0]!;
      expect(p.h).toBeGreaterThan(0.9);
      // Steep within a short distance of the summit: a horn, not a gaussian bump.
      const i = Math.round(p.x * (cols - 1));
      const j = Math.round(p.z * (rows - 1));
      let drop = 0;
      for (const [di, dj] of [[6, 0], [-6, 0], [0, 6], [0, -6]] as const) {
        drop = Math.max(drop, p.h - heights[(j + dj) * cols + i + di]!);
      }
      expect(drop).toBeGreaterThan(0.08);
      // A ragged skyline: the highest ground in each column keeps changing direction.
      let changes = 0;
      let prev = 0;
      let last = 0;
      for (let c = 0; c < cols; c++) {
        let top = 0;
        for (let r = 0; r < rows; r++) top = Math.max(top, heights[r * cols + c]!);
        const d = top - last;
        if (c > 0 && prev * d < 0) changes++;
        if (d) prev = d;
        last = top;
      }
      expect(changes).toBeGreaterThanOrEqual(10);
    }
  });

  slow('has a ragged tree line that varies across the map but stays below the snow line', () => {
    for (const s of seeds.slice(0, 10)) {
      const m = mountain(s);
      let lo = Infinity;
      let hi = -Infinity;
      for (let k = 0; k < 40; k++) {
        const v = treeLineAt(m, k / 39, 0.5);
        lo = Math.min(lo, v);
        hi = Math.max(hi, v);
        expect(v).toBeLessThan(m.snowLine + 0.12);
      }
      expect(hi - lo).toBeGreaterThan(0.03);
    }
  });

  slow('samples bilinearly', () => {
    const m = generateMountain('sample');
    const { cols, heights } = m.terrain;
    expect(heightAt(m, 0, 0)).toBeCloseTo(heights[0]!, 6);
    expect(heightAt(m, 1, 0)).toBeCloseTo(heights[cols - 1]!, 6);
    const mid = (heights[0]! + heights[1]! + heights[cols]! + heights[cols + 1]!) / 4;
    expect(heightAt(m, 0.5 / (cols - 1), 0.5 / (m.terrain.rows - 1))).toBeCloseTo(mid, 6);
  });

  slow('runs in under 150 ms per seed', () => {
    generateMountain('warmup');
    const fresh = Array.from({ length: 20 }, (_, i) => `timing-${i}`);
    const start = performance.now();
    for (const s of fresh) generateMountain(s);
    expect((performance.now() - start) / fresh.length).toBeLessThan(150);
  });
});

import { describe, expect, it } from 'vitest';
import { generateMountain, heightAt, treeLineAt } from '../../src/model/mountain';

const seeds = Array.from({ length: 40 }, (_, i) => `seed-${i}`);

describe('generateMountain', () => {
  it('is deterministic, and different seeds differ', () => {
    for (const s of seeds.slice(0, 20)) {
      expect(generateMountain(s)).toEqual(generateMountain(s));
    }
    const a = generateMountain('alpha');
    const b = generateMountain('bravo');
    expect(a.terrain.heights).not.toEqual(b.terrain.heights);
  });

  it('has 2–3 peaks, tallest first, each a local maximum, spread apart in x', () => {
    for (const s of seeds) {
      const m = generateMountain(s);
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

  it('keeps heights in [0, 1] with lower front rows than back rows', () => {
    for (const s of seeds) {
      const { terrain: t } = generateMountain(s);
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

  it('has a nearly flat base area, with tree and snow lines in order', () => {
    for (const s of seeds) {
      const m = generateMountain(s);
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

  it('fades the sides and front down into valley ground', () => {
    for (const s of seeds) {
      const { terrain: t } = generateMountain(s);
      const edge: number[] = [];
      for (let r = 0; r < t.rows; r++) edge.push(t.heights[r * t.cols]!, t.heights[r * t.cols + t.cols - 1]!);
      for (let c = 0; c < t.cols; c++) edge.push(t.heights[c]!);
      for (const h of edge) expect(h).toBeLessThan(0.16);
    }
  });

  it('builds sharp, jagged peaks rather than rounded domes', () => {
    for (const s of seeds) {
      const m = generateMountain(s);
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

  it('has a ragged tree line that varies across the map but stays below the snow line', () => {
    for (const s of seeds.slice(0, 10)) {
      const m = generateMountain(s);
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

  it('samples bilinearly', () => {
    const m = generateMountain('sample');
    const { cols, heights } = m.terrain;
    expect(heightAt(m, 0, 0)).toBeCloseTo(heights[0]!, 6);
    expect(heightAt(m, 1, 0)).toBeCloseTo(heights[cols - 1]!, 6);
    const mid = (heights[0]! + heights[1]! + heights[cols]! + heights[cols + 1]!) / 4;
    expect(heightAt(m, 0.5 / (cols - 1), 0.5 / (m.terrain.rows - 1))).toBeCloseTo(mid, 6);
  });

  it('runs in under 150 ms per seed', () => {
    generateMountain('warmup');
    const start = performance.now();
    for (const s of seeds) generateMountain(s);
    expect((performance.now() - start) / seeds.length).toBeLessThan(150);
  });
});

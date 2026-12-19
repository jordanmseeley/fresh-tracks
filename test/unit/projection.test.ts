import { describe, expect, it } from 'vitest';
import { MAX_SKY, depthScale, fit, project } from '../../src/render/projection';
import { generateMountain, heightAt, treeLineAt } from '../../src/model/mountain';
import { plantTrees, shapeAt } from '../../src/render/trees';
import { plantRock } from '../../src/render/rock';

const VIEWPORTS = [
  ['portrait phone', 390, 844],
  ['short phone', 390, 664],
  ['landscape', 1280, 800],
  ['square', 800, 800],
  ['ultrawide', 1920, 800],
] as const;

describe('project', () => {
  const cam = fit(1280, 800);

  it('moves up the screen as z grows', () => {
    for (const h of [0, 0.5, 1]) {
      let prev = Infinity;
      for (let z = 0; z <= 1; z += 0.1) {
        const { py } = project(0.5, z, h, cam);
        expect(py).toBeLessThan(prev);
        prev = py;
      }
    }
  });

  it('moves up the screen as elevation grows', () => {
    let prev = Infinity;
    for (let h = 0; h <= 1; h += 0.1) {
      const { py } = project(0.3, 0.4, h, cam);
      expect(py).toBeLessThan(prev);
      prev = py;
    }
  });

  it('keeps x left to right', () => {
    expect(project(0.2, 0.5, 0.3, cam).px).toBeLessThan(project(0.8, 0.5, 0.3, cam).px);
  });
});

describe('fit: the terrain fills the frame', () => {
  for (const [name, w, h] of VIEWPORTS) {
    it(`covers the left, right and bottom edges, with at most a quarter sky: ${name}`, () => {
      const cam = fit(w, h);
      for (const seed of ['aspen', 'faceshot', 'seed-7']) {
        const m = generateMountain(seed);
        // The screen's left and right edges fall on ground, at every depth.
        for (let z = 0; z <= 1; z += 0.05) {
          expect(project(cam.x0, z, heightAt(m, cam.x0, z), cam).px).toBeLessThanOrEqual(0.5);
          expect(project(cam.x1, z, heightAt(m, cam.x1, z), cam).px).toBeGreaterThanOrEqual(w - 0.5);
        }
        // The front edge of the world is below the bottom of the screen, for any x.
        for (let x = cam.x0; x <= cam.x1; x += 0.02) {
          expect(project(x, 0, heightAt(m, x, 0), cam).py).toBeGreaterThanOrEqual(h);
        }
      }
      // Sky is only the strip above the far edge of the ground, and the world covers the crop.
      expect(cam.horizon).toBeLessThanOrEqual(MAX_SKY * h);
      expect(project(0.5, 1, 0, cam).py).toBeCloseTo(cam.horizon, 6);
      expect(cam.x0).toBeGreaterThanOrEqual(0);
      expect(cam.x1).toBeLessThanOrEqual(1);
    });
  }

  it('shows the whole width of the world on wide screens and a central slice on phones', () => {
    const wide = fit(1280, 800);
    expect(wide.x0).toBeCloseTo(0);
    expect(wide.x1).toBeCloseTo(1);
    const phone = fit(390, 844);
    expect(phone.x1 - phone.x0).toBeLessThan(0.7);
    expect((phone.x0 + phone.x1) / 2).toBeCloseTo(0.5);
  });

  it('keeps the massif on screen: the summits land in the top half of a phone', () => {
    for (const [, w, h] of VIEWPORTS) {
      const cam = fit(w, h);
      for (const seed of ['aspen', 'bluebird', 'cornice']) {
        const peak = generateMountain(seed).peaks[0]!;
        const { px, py } = project(peak.x, peak.z, peak.h, cam);
        expect(py).toBeGreaterThan(0);
        expect(py).toBeLessThan(0.5 * h);
        if (w < h) expect(px).toBeGreaterThan(0);
      }
    }
  });
});

describe('plantTrees', () => {
  const m = generateMountain('aspen');
  const flat = (b: ReturnType<typeof plantTrees>) => b.flat();

  it('is deterministic for a seed', () => {
    expect(flat(plantTrees(m))).toEqual(flat(plantTrees(generateMountain('aspen'))));
  });

  it('plants only below the ragged tree line, and some trees', () => {
    const trees = flat(plantTrees(m));
    // A carpet: tens of thousands of tiny trees across the world.
    expect(trees.length).toBeGreaterThan(15_000);
    for (const t of trees) expect(t.size).toBeLessThan(8);
    for (const t of trees) expect(t.h).toBeLessThan(treeLineAt(m, t.x, t.z));
  });

  it('orders each row back to front', () => {
    for (const bucket of plantTrees(m)) {
      for (let i = 1; i < bucket.length; i++) expect(bucket[i - 1]!.z).toBeGreaterThanOrEqual(bucket[i]!.z);
    }
  });

  it('thins out and shrinks trees as they near the tree line', () => {
    const trees = flat(plantTrees(m));
    const near = trees.filter((t) => treeLineAt(m, t.x, t.z) - t.h < 0.04);
    const far = trees.filter((t) => treeLineAt(m, t.x, t.z) - t.h > 0.15);
    expect(near.length).toBeGreaterThan(0);
    expect(far.length).toBeGreaterThan(0);
    const mean = (ts: typeof trees) => ts.reduce((s, t) => s + t.size / depthScale(t.z), 0) / ts.length;
    expect(mean(near)).toBeLessThan(mean(far));
  });
});

describe('plantRock', () => {
  const m = generateMountain('cornice');

  it('is deterministic and only draws bold streaks on steep ground above the trees', () => {
    const a = plantRock(m).flat();
    expect(a).toEqual(plantRock(generateMountain('cornice')).flat());
    for (const s of a) {
      expect(s.h).toBeGreaterThanOrEqual(m.treeLine);
      expect(shapeAt(m, s.x, s.z).slope).toBeGreaterThan(0.85);
      // Aligned with the fall line: a unit vector pointing downhill.
      expect(Math.hypot(s.dx, s.dz)).toBeCloseTo(1, 5);
      expect(s.fall).toBeLessThan(0);
    }
  });

  it('waits for downhill rock tips before painting on a phone', () => {
    const cam = fit(390, 844);
    const rows = plantRock(m, cam);
    let delayed = 0;
    rows.forEach((strokes, row) => {
      for (const s of strokes) {
        const head = Math.floor(s.z * rows.length);
        expect(row).toBeLessThanOrEqual(head);
        if (row < head) {
          expect(s.dz).toBeLessThan(0);
          delayed++;
        }
      }
    });
    expect(delayed).toBeGreaterThan(0);
  });

  it('groups streaks into chutes and bands: none stands alone', () => {
    const a = plantRock(m).flat();
    expect(a.length).toBeGreaterThan(20);
    for (const s of a) {
      const near = a.filter((o) => Math.hypot(o.x - s.x, o.z - s.z) < 0.06).length;
      expect(near).toBeGreaterThanOrEqual(3);
    }
  });
});

import { describe, expect, it } from 'vitest';
import { MAP_ASPECT, fit, project } from '../../src/render/projection';
import { generateMountain, treeLineAt } from '../../src/model/mountain';
import { plantTrees } from '../../src/render/trees';

describe('project', () => {
  it('moves up the screen as z grows', () => {
    for (const h of [0, 0.5, 1]) {
      let prev = Infinity;
      for (let z = 0; z <= 1; z += 0.1) {
        const { py } = project(0.5, z, h);
        expect(py).toBeLessThan(prev);
        prev = py;
      }
    }
  });

  it('moves up the screen as elevation grows', () => {
    let prev = Infinity;
    for (let h = 0; h <= 1; h += 0.1) {
      const { py } = project(0.3, 0.4, h);
      expect(py).toBeLessThan(prev);
      prev = py;
    }
  });

  it('keeps x left to right and the whole map inside its box', () => {
    expect(project(0.2, 0.5, 0.3).px).toBeLessThan(project(0.8, 0.5, 0.3).px);
    for (const [x, z, h] of [[0, 0, 0], [1, 0, 0], [0, 1, 1], [1, 1, 1]] as const) {
      const { px, py } = project(x, z, h);
      expect(px).toBeGreaterThanOrEqual(0);
      expect(px).toBeLessThanOrEqual(MAP_ASPECT);
      expect(py).toBeGreaterThanOrEqual(0);
      expect(py).toBeLessThanOrEqual(1);
    }
  });
});

describe('fit', () => {
  it('on landscape screens contains the map and centres it', () => {
    for (const [w, h] of [[1200, 600], [900, 600], [1280, 800]] as const) {
      const f = fit(w, h);
      expect(f.scale * MAP_ASPECT).toBeLessThanOrEqual(w + 1e-9);
      expect(f.scale).toBeLessThanOrEqual(h + 1e-9);
      expect(f.ox).toBeCloseTo(w - f.ox - f.scale * MAP_ASPECT);
      expect(f.oy).toBeCloseTo(h - f.oy - f.scale);
    }
  });

  it('on portrait screens fills the height, crops the sides and centres on the focus', () => {
    for (const [w, h] of [[390, 844], [390, 664], [600, 900]] as const) {
      const f = fit(w, h, 0.9);
      expect(f.scale).toBe(h);
      expect(f.oy).toBe(0);
      // The map still covers the whole screen; no edge shows.
      expect(f.ox).toBeLessThanOrEqual(0);
      expect(f.ox + MAP_ASPECT * f.scale).toBeGreaterThanOrEqual(w);
      // The focus sits at the middle of the screen.
      expect(f.ox + 0.9 * f.scale).toBeCloseTo(w / 2);
    }
  });

  it('never slides the map past its own edges', () => {
    const w = 390;
    const h = 664;
    expect(fit(w, h, 0).ox).toBe(0);
    expect(fit(w, h, MAP_ASPECT).ox).toBeCloseTo(w - MAP_ASPECT * h);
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
    expect(trees.length).toBeGreaterThan(200);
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
    const mean = (ts: typeof trees) => ts.reduce((s, t) => s + t.size / (1 - 0.18 * t.z), 0) / ts.length;
    expect(mean(near)).toBeLessThan(mean(far));
  });
});

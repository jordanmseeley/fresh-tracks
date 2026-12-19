import { expect, test } from 'vitest';
import { placeNames, trailNames } from '../../src/trail-labels';

test('the same seed yields the same sample answers independent of the viewport', () => {
  expect(trailNames('bluebird')).toEqual(trailNames('bluebird'));
  expect(trailNames('cornice')).not.toEqual(trailNames('bluebird'));
});

test('label placement avoids a marker, a parallel lift and another name', () => {
  const points = Array.from({ length: 65 }, (_, i) => ({ x: 102, y: 50 + 7 * i }));
  const paths = ['Badger Shuffle', 'Splat Alley'].map((name) => ({ name, points, marker: points[34] }));
  const lines = [{ top: { x: 90, y: 50 }, bottom: { x: 90, y: 498 } }];
  const labels = placeNames(paths, lines, 460, 570, 1, (name) => name.length * 7);
  expect(labels).toHaveLength(2);
  expect(labels.every((l) => l.penalty === 0)).toBe(true);
  expect(Math.abs(labels[0].y - labels[1].y)).toBeGreaterThan(80);
});

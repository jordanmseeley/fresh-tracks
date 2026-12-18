import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from '../../src/model/rng';

describe('createRng', () => {
  it('gives the same sequence for the same seed', () => {
    const a = createRng('powder');
    const b = createRng('powder');
    expect(Array.from({ length: 5 }, a)).toEqual(Array.from({ length: 5 }, b));
  });

  it('gives different sequences for different seeds', () => {
    expect(createRng('powder')()).not.toEqual(createRng('crud')());
  });

  it('stays in [0, 1)', () => {
    const r = createRng(42);
    for (let i = 0; i < 10_000; i++) {
      const x = r();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });

  it('hashes strings to stable 32-bit seeds', () => {
    expect(hashSeed('powder')).toBe(hashSeed('powder'));
    expect(hashSeed('powder')).toBeLessThan(2 ** 32);
  });
});

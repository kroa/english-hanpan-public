import { describe, expect, it } from 'vitest';
import { createSeededRng, pickN, randomInt, shuffle } from './random';

describe('createSeededRng', () => {
  it('repeats the same sequence for the same seed and differs for another seed', () => {
    const a = createSeededRng(42);
    const b = createSeededRng(42);
    const c = createSeededRng(43);
    const seqA = Array.from({ length: 5 }, a);
    expect(Array.from({ length: 5 }, b)).toEqual(seqA);
    expect(Array.from({ length: 5 }, c)).not.toEqual(seqA);
  });

  it('stays in [0, 1)', () => {
    const rng = createSeededRng(7);
    for (let i = 0; i < 2000; i++) {
      const x = rng();
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(1);
    }
  });
});

describe('randomInt', () => {
  it('clamps an out-of-range rng and rejects bad max', () => {
    expect(randomInt(3, () => 1)).toBe(2);
    expect(randomInt(3, () => -0.5)).toBe(0);
    expect(randomInt(1, () => 0.99)).toBe(0);
    expect(() => randomInt(0, () => 0)).toThrow(RangeError);
    expect(() => randomInt(2.5, () => 0)).toThrow(RangeError);
  });
});

describe('shuffle / pickN', () => {
  it('keeps every item exactly once and does not mutate the input', () => {
    const input = [1, 2, 3, 4, 5, 6] as const;
    const out = shuffle(input, createSeededRng(1));
    expect([...out].sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(input).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('is deterministic per seed', () => {
    expect(shuffle([1, 2, 3, 4, 5], createSeededRng(9))).toEqual(shuffle([1, 2, 3, 4, 5], createSeededRng(9)));
  });

  it('spreads every item over every position (no bias toward the first slot)', () => {
    const rng = createSeededRng(123);
    const counts = [0, 0, 0, 0];
    const runs = 4000;
    for (let i = 0; i < runs; i++) {
      const i = shuffle([0, 1, 2, 3], rng).indexOf(0);
      counts[i] = (counts[i] ?? 0) + 1;
    }
    for (const c of counts) {
      expect(c).toBeGreaterThan(runs / 4 - 150);
      expect(c).toBeLessThan(runs / 4 + 150);
    }
  });

  it('pickN returns n distinct items, or all when n is larger, or none for n <= 0', () => {
    const rng = createSeededRng(5);
    const picked = pickN(['a', 'b', 'c', 'd'], 2, rng);
    expect(picked).toHaveLength(2);
    expect(new Set(picked).size).toBe(2);
    expect(pickN(['a', 'b'], 5, rng)).toHaveLength(2);
    expect(pickN(['a', 'b'], 0, rng)).toEqual([]);
    expect(pickN(['a', 'b'], -1, rng)).toEqual([]);
  });
});

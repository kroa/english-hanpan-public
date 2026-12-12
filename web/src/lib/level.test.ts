import { describe, expect, it } from 'vitest';
import { COMPANION_LEVELS, levelFromStars, starsAtLevel, starsForNextLevel } from './level';

describe('levelFromStars (stars = 5 * n * (n - 1))', () => {
  it.each([
    [0, 1], [1, 1], [9, 1], [10, 2], [29, 2], [30, 3], [59, 3], [60, 4], [99, 4], [100, 5],
    [279, 7], [280, 8], [449, 9], [450, 10], [659, 11], [660, 12], [1049, 14], [1050, 15], [1899, 19], [1900, 20], [4349, 29], [4350, 30],
  ])('%i stars -> level %i', (stars, level) => { expect(levelFromStars(stars)).toBe(level); });

  it.each([-1, -100, NaN, Infinity, -Infinity, 2.5, 10.5])('treats %j as level 1', (v) => { expect(levelFromStars(v)).toBe(1); });

  it('is exact on every boundary up to level 2000 and never drops', () => {
    let last = 1;
    for (let n = 1; n <= 2000; n += 1) {
      const at = starsAtLevel(n);
      expect(levelFromStars(at)).toBe(n);
      if (n > 1) expect(levelFromStars(at - 1)).toBe(n - 1);
      expect(levelFromStars(at)).toBeGreaterThanOrEqual(last);
      last = levelFromStars(at);
    }
  });
  it('survives very large safe integers', () => {
    const n = levelFromStars(Number.MAX_SAFE_INTEGER);
    expect(starsAtLevel(n)).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
    expect(starsAtLevel(n + 1)).toBeGreaterThan(Number.MAX_SAFE_INTEGER);
  });
});

describe('starsForNextLevel', () => {
  it.each([[0, 10], [9, 1], [10, 20], [99, 1], [100, 50], [-5, 10], [NaN, 10]])('%j -> %i', (stars, need) => { expect(starsForNextLevel(stars)).toBe(need); });
});

describe('companion unlock levels', () => {
  it('are 5, 8, 10, 15, 20 and match the spec stars', () => {
    expect(Object.values(COMPANION_LEVELS)).toEqual([5, 8, 10, 15, 20]);
    expect(Object.values(COMPANION_LEVELS).map(starsAtLevel)).toEqual([100, 280, 450, 1050, 1900]);
  });
});

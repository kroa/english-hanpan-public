import { describe, expect, it } from 'vitest';
import { STAR_THRESHOLDS, starsFor, starsForRound } from './stars';

describe('starsFor', () => {
  it('uses 80% / 50%', () => {
    expect(STAR_THRESHOLDS).toEqual({ three: 80, two: 50 });
  });

  // first-game-flow.md 4-2 / E2 boundary table
  it.each([
    [4, 5, 3],
    [3, 5, 2],
    [2, 5, 1],
    [0, 5, 1],
    [5, 5, 3],
    [7, 8, 3],
    [6, 8, 2],
    [4, 8, 2],
    [3, 8, 1],
    [8, 10, 3],
    [7, 10, 2],
    [5, 10, 2],
    [4, 10, 1],
    [10, 10, 3],
    [0, 10, 1],
    // 6 questions (1학년): 80% = 4.8 -> 5 needed
    [6, 6, 3],
    [5, 6, 3],
    [4, 6, 2],
    [3, 6, 2],
    [2, 6, 1],
    [0, 6, 1],
    // 12 questions (5~6학년): 80% = 9.6 -> 10 needed, 50% = 6
    [12, 12, 3],
    [10, 12, 3],
    [9, 12, 2],
    [7, 12, 2],
    [6, 12, 2],
    [5, 12, 1],
    [0, 12, 1],
  ])('%i / %i -> %i stars', (correct, total, stars) => {
    expect(starsFor(correct, total)).toBe(stars);
  });

  it('exactly 80% / 50% reach the star, just below does not (integer math, no float drift)', () => {
    expect(starsFor(80, 100)).toBe(3);
    expect(starsFor(79, 100)).toBe(2);
    expect(starsFor(50, 100)).toBe(2);
    expect(starsFor(49, 100)).toBe(1);
    // 0.8 * 10 and similar are where float comparison would slip
    expect(starsFor(4, 5)).toBe(3);
    expect(starsFor(1, 2)).toBe(2);
    expect(starsFor(0, 1)).toBe(1);
    expect(starsFor(1, 1)).toBe(3);
  });

  it('an empty round still returns the minimum 1 star', () => {
    expect(starsFor(0, 0)).toBe(1);
  });

  it.each([
    [-1, 5],
    [6, 5],
    [1.5, 5],
    [1, -1],
    [1, 2.5],
    [Number.NaN, 5],
    [1, Number.POSITIVE_INFINITY],
  ])('rejects invalid input %s / %s', (correct, total) => {
    expect(() => starsFor(correct, total)).toThrow(RangeError);
  });
});

describe('starsForRound', () => {
  const results = (firstTries: number, total: number) =>
    Array.from({ length: total }, (_, i) => ({ firstTry: i < firstTries }));

  it('counts first-try answers only', () => {
    expect(starsForRound(results(4, 5))).toBe(3);
    expect(starsForRound(results(3, 5))).toBe(2);
    expect(starsForRound(results(0, 5))).toBe(1);
    expect(starsForRound([])).toBe(1);
  });
});

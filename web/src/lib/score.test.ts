import { describe, expect, it } from 'vitest';
import { addStars, filledSlots } from './score';

describe('addStars', () => {
  it('adds earned stars', () => {
    expect(addStars(0, 1)).toBe(1);
    expect(addStars(4, 3)).toBe(7);
    expect(addStars(5, 0)).toBe(5);
  });

  it('rejects negative, fractional and non-finite values', () => {
    expect(() => addStars(-1, 1)).toThrow(RangeError);
    expect(() => addStars(0, -1)).toThrow(RangeError);
    expect(() => addStars(0.5, 1)).toThrow(RangeError);
    expect(() => addStars(0, Number.NaN)).toThrow(RangeError);
    expect(() => addStars(Number.MAX_SAFE_INTEGER + 1, 1)).toThrow(RangeError);
  });
});

describe('filledSlots', () => {
  it('fills up to the slot count', () => {
    expect(filledSlots(0, 5)).toBe(0);
    expect(filledSlots(1, 5)).toBe(1);
    expect(filledSlots(4, 5)).toBe(4);
    expect(filledSlots(5, 5)).toBe(5);
    expect(filledSlots(6, 5)).toBe(5);
  });

  it('handles odd inputs', () => {
    expect(filledSlots(-3, 5)).toBe(0);
    expect(filledSlots(2.9, 5)).toBe(2);
    expect(filledSlots(3, 0)).toBe(0);
    expect(filledSlots(3, -2)).toBe(0);
  });
});

import { clamp } from './clamp';

/** Add earned stars to a score. Negative, fractional, or non-finite input is rejected. */
export function addStars(score: number, earned: number): number {
  if (!Number.isSafeInteger(score) || score < 0) {
    throw new RangeError('score must be a non-negative integer');
  }
  if (!Number.isSafeInteger(earned) || earned < 0) {
    throw new RangeError('earned must be a non-negative integer');
  }
  return score + earned;
}

/** How many of `slots` star icons are filled for a score. */
export function filledSlots(score: number, slots: number): number {
  return clamp(Math.floor(score), 0, Math.max(0, slots));
}

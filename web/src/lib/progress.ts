import { clamp } from './clamp';

/** Fraction 0..1 used for the scaleX of the fill. */
export function progressFraction(value: number, min = 0, max = 100): number {
  if (max <= min) {
    return 0;
  }
  return (clamp(value, min, max) - min) / (max - min);
}

/** Step a progress value, staying in range. */
export function stepProgress(value: number, step: number, min = 0, max = 100): number {
  return clamp(value + step, min, max);
}

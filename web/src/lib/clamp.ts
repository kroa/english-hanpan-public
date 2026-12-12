/** Clamp a number into [min, max]. NaN collapses to min so callers never render NaN. */
export function clamp(value: number, min: number, max: number): number {
  if (min > max) {
    throw new RangeError('min must be <= max');
  }
  if (Number.isNaN(value)) {
    return min;
  }
  return Math.min(max, Math.max(min, value));
}

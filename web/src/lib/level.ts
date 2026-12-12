/**
 * Level is derived from total stars, never stored (ADR 0019 3절, docs/specs/expansion-teen-adult.md 7절):
 * stars needed for level n = 5 * n * (n - 1). Stars never shrink, so the level never drops. Pure.
 */

/** Total stars at which level n starts. */
export const starsAtLevel = (n: number): number => 5 * n * (n - 1);

/** Companion dog unlock levels (one place, so a decision change is a one-line edit). */
export const COMPANION_LEVELS = { firstVisit: 5, visitsOften: 8, room: 10, moveIn: 15, familyPhoto: 20 } as const;

const valid = (stars: number) => Number.isFinite(stars) && Number.isInteger(stars) && stars > 0;

export function levelFromStars(stars: number): number {
  if (!valid(stars)) return 1;
  // Start from the closed form, then fix any floating point error with a correction loop.
  let n = Math.max(1, Math.floor((1 + Math.sqrt(1 + (4 * stars) / 5)) / 2));
  while (starsAtLevel(n + 1) <= stars) n += 1;
  while (n > 1 && starsAtLevel(n) > stars) n -= 1;
  return n;
}

/** Stars still needed to reach the next level. */
export function starsForNextLevel(stars: number): number {
  const total = valid(stars) ? stars : 0;
  return starsAtLevel(levelFromStars(total) + 1) - total;
}

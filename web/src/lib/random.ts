/**
 * Injectable randomness for game logic (listen-game.md 설계 메모 1절). Game code never calls
 * Math.random directly: it takes an Rng, so the same seed always builds the same round. Pure.
 */

/** Returns a number in [0, 1). */
export type Rng = () => number;

/** mulberry32: small, fast, good enough for shuffling a handful of cards. */
export function createSeededRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Integer in [0, max). Guards against an Rng that returns exactly 1 or a negative number. */
export function randomInt(max: number, rng: Rng): number {
  if (!Number.isSafeInteger(max) || max <= 0) {
    throw new RangeError('max must be a positive integer');
  }
  const i = Math.floor(rng() * max);
  return Math.min(max - 1, Math.max(0, i));
}

/** Fisher-Yates. Returns a new array; the input is untouched. */
export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = randomInt(i + 1, rng);
    const tmp = out[i] as T;
    out[i] = out[j] as T;
    out[j] = tmp;
  }
  return out;
}

/** n distinct items (by position) in random order; fewer when the input is shorter. */
export function pickN<T>(items: readonly T[], n: number, rng: Rng): T[] {
  return shuffle(items, rng).slice(0, Math.max(0, n));
}

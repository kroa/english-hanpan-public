/**
 * Stars for one finished round, shared by every game (first-game-flow.md 4-2, 정책 결정 1번). Pure.
 * Integer comparison only: correct x 100 >= total x percent. A finished round earns at least 1 star.
 */

export type RoundStars = 1 | 2 | 3;

/** First-try accuracy thresholds in percent. A hypothesis, to be tuned after launch. */
export const STAR_THRESHOLDS = { three: 80, two: 50 } as const;

/**
 * @param correct questions answered right on the first try
 * @param total questions in the round
 */
export function starsFor(correct: number, total: number): RoundStars {
  if (!Number.isSafeInteger(total) || total < 0) {
    throw new RangeError('total must be a non-negative integer');
  }
  if (!Number.isSafeInteger(correct) || correct < 0 || correct > total) {
    throw new RangeError('correct must be an integer from 0 to total');
  }
  if (total === 0) return 1;
  if (correct * 100 >= total * STAR_THRESHOLDS.three) return 3;
  if (correct * 100 >= total * STAR_THRESHOLDS.two) return 2;
  return 1;
}

/** Same rule over per-question results. */
export function starsForRound(results: readonly { readonly firstTry: boolean }[]): RoundStars {
  return starsFor(results.filter((r) => r.firstTry).length, results.length);
}

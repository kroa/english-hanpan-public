/** Test helper: per-question results from a list of first-try flags. */
import type { QuestionResult } from './game/round';

export function createRoundResults(flags: readonly boolean[]): QuestionResult[] {
  return flags.map((firstTry, i) => ({ wordId: `w${String(i)}`, wrongTaps: firstTry ? 0 : 1, correct: firstTry, firstTry }));
}

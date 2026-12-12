/**
 * Sentence-dictation difficulty limits in one table (dictation-game.md 15-4, ADR 0018 revision 1 B/E).
 * Counts are words per sentence (`words.length`, punctuation excluded). The validator reads every number from here.
 */
import type { Grade } from '../lib/grade';

export interface DictationGradeLimits {
  /** Most words in one sentence. */
  readonly maxWords: number;
  /** Mean words per sentence of the grade file must not be above this. */
  readonly maxAvgWords: number;
  /** Letters only (no spaces or marks) in one sentence; draft values, the content team may adjust. */
  readonly maxLetters: number;
  /** Longest Korean meaning (`ko`), spaces included. */
  readonly maxKoLength: number;
  /** At least `count` sentences with exactly `words` words (grades 1~2 only). */
  readonly minShort: { readonly words: number; readonly count: number } | null;
}

export const DICTATION_LIMITS: Readonly<Record<Grade, DictationGradeLimits>> = {
  1: { maxWords: 3, maxAvgWords: 2.5, maxLetters: 12, maxKoLength: 14, minShort: { words: 2, count: 12 } },
  2: { maxWords: 4, maxAvgWords: 3.4, maxLetters: 15, maxKoLength: 14, minShort: { words: 3, count: 16 } },
  3: { maxWords: 4, maxAvgWords: 3.8, maxLetters: 18, maxKoLength: 20, minShort: null },
  4: { maxWords: 5, maxAvgWords: 4.9, maxLetters: 22, maxKoLength: 20, minShort: null },
  5: { maxWords: 6, maxAvgWords: 5.3, maxLetters: 26, maxKoLength: 24, minShort: null },
  6: { maxWords: 7, maxAvgWords: 6.0, maxLetters: 30, maxKoLength: 24, minShort: null },
};

/**
 * What every game shares at the end of a round (ADR 0013 1절): per-question results and the outcome built from them.
 * Pure. Stars come from `starsForRound` and are computed only here, so no game or screen counts stars itself.
 */
import { starsForRound, type RoundStars } from './stars';

interface ResultBase {
  /** Wrong taps (or wrong attempts) before the question ended. */
  readonly wrongTaps: number;
  /** Answered without the answer being revealed. */
  readonly correct: boolean;
  /** Answered with nothing wrong first. Only this counts toward the score and stars. Hints do not matter. */
  readonly firstTry: boolean;
}

/**
 * One question's result: a word (listen, spelling) or a sentence (dictation), never both (ADR 0017 14-5). Sentence results
 * never reach the word statistics (`progress.words`).
 */
export type QuestionResult =
  | (ResultBase & { readonly wordId: string; readonly sentenceId?: undefined; readonly selfChecked?: undefined })
  | (ResultBase & {
      readonly sentenceId: string;
      readonly wordId?: undefined;
      /** Handwriting round: the child judged the answer ("맞았어요/다시 쓸래요/틀렸어요", ADR 0018 5절). Memory only, never saved. */
      readonly selfChecked?: true;
    });

export interface RoundOutcome {
  readonly total: number;
  /** First-try correct answers ("정답 수"). A revealed or retried question is not counted. */
  readonly correct: number;
  readonly stars: RoundStars;
  /** "알고 있는 단어": word results answered right on the first try (empty in a dictation round). */
  readonly knownWordIds: readonly string[];
  /** "다시 볼 단어": missed at least once or revealed. Word results only (empty in a dictation round). */
  readonly reviewWordIds: readonly string[];
  /** "다시 볼 문장": sentences not answered on the first try (same rule as reviewWordIds). Empty in word games. */
  readonly reviewSentenceIds: readonly string[];
  readonly results: readonly QuestionResult[];
  /** Every question first try, with at least PERFECT_MIN_QUESTIONS questions ("다 맞힘"). */
  readonly perfect: boolean;
  /** Longest run of first-try answers in question order. */
  readonly bestRun: number;
}

/** A round needs this many questions to count as "다 맞힘" (treasure-bonus.md 15-1). */
export const PERFECT_MIN_QUESTIONS = 5;

/** Every one of `total` questions has an answer, none was missed, and there are at least PERFECT_MIN_QUESTIONS. */
export function isPerfectRound(results: readonly QuestionResult[], total: number): boolean {
  return total >= PERFECT_MIN_QUESTIONS && results.length === total && results.every((r) => r.firstTry);
}

/** The longest stretch of first-try answers in question order (a miss resets it). */
export function longestFirstTryRun(results: readonly QuestionResult[]): number {
  let best = 0;
  let run = 0;
  for (const r of results) {
    run = r.firstTry ? run + 1 : 0;
    if (run > best) best = run;
  }
  return best;
}

/** Outcome of a finished round. Call it only when the round is done; a quit round never gets here. */
export function roundOutcome(results: readonly QuestionResult[]): RoundOutcome {
  const wordIds = (keep: (r: QuestionResult) => boolean) => results.flatMap((r) => (keep(r) && r.wordId !== undefined ? [r.wordId] : []));
  const correct = results.filter((r) => r.firstTry).length;
  return {
    total: results.length,
    correct,
    stars: starsForRound(results),
    knownWordIds: wordIds((r) => r.firstTry),
    reviewWordIds: wordIds((r) => !r.firstTry),
    reviewSentenceIds: results.flatMap((r) => (!r.firstTry && r.sentenceId !== undefined ? [r.sentenceId] : [])),
    results,
    perfect: isPerfectRound(results, results.length),
    bestRun: longestFirstTryRun(results),
  };
}

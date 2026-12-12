/**
 * Handwriting dictation: the self-check reducer (dictation-game.md 6절 table, ADR 0018 5절). Pure. The child writes, opens
 * the answer, and judges it: "맞았어요" / "다시 쓸래요" (first try only) / "틀렸어요". No stroke and no picture ever comes in
 * here: the screen only sends `finishWriting` once `hasEnoughInk` is true. Stars, "다 맞았어요", the review list and boxes use
 * the usual QuestionResult rules (roundOutcome, starsForRound, settleRound, updateReview: unchanged).
 */
import type { DictationSentence } from '../../data/dictationSchema';
import { roundOutcome, type QuestionResult, type RoundOutcome } from './round';

export type InkPhase =
  | 'ready'
  /** Writing on the notebook (attempt 1 or 2). */
  | 'writing'
  /** The answer is open next to the writing; the three buttons wait. */
  | 'compare'
  /** "맞았어요" was chosen: praise shows until `next`. */
  | 'praised'
  /** "틀렸어요": copy the answer, then `copyDone` (copying never changes the result). */
  | 'copy'
  | 'done';

export type SelfCheck = 'right' | 'again' | 'wrong';

export interface InkQuestion {
  readonly sentence: DictationSentence;
  readonly review: boolean;
}

export interface InkDictationState {
  readonly phase: InkPhase;
  readonly questions: readonly InkQuestion[];
  readonly index: number;
  readonly attempt: 1 | 2;
  /** Changes for every new writing (next sentence, "다시 쓸래요"): the screen keys the notebook with it, so the strokes go. */
  readonly writeKey: number;
  /** The last choice was "맞았어요" (celebrate). */
  readonly lastCelebrate: boolean;
  readonly results: readonly QuestionResult[];
}

export type InkDictationAction =
  | { readonly type: 'start' }
  | { readonly type: 'finishWriting' }
  | { readonly type: 'choose'; readonly choice: SelfCheck }
  | { readonly type: 'copyDone' }
  | { readonly type: 'next' };

export function createInkDictationState(questions: readonly InkQuestion[]): InkDictationState {
  return { phase: 'ready', questions, index: 0, attempt: 1, writeKey: 0, lastCelebrate: false, results: [] };
}

/**
 * Back from the keyboard to handwriting mid-round (ADR 0018 9절): finished sentences keep their results, the current one is a
 * fresh first writing. `writeKey` must differ from the last one used so the notebook starts empty.
 */
export function resumeInkDictationState(
  questions: readonly InkQuestion[],
  index: number,
  results: readonly QuestionResult[],
  writeKey: number,
): InkDictationState {
  const at = Math.max(0, Math.min(index, questions.length));
  return { phase: at < questions.length ? 'writing' : 'done', questions, index: at, attempt: 1, writeKey, lastCelebrate: false, results };
}

function advance(state: InkDictationState): InkDictationState {
  const index = state.index + 1;
  if (index >= state.questions.length) return { ...state, phase: 'done' };
  return { ...state, phase: 'writing', index, attempt: 1, writeKey: state.writeKey + 1, lastCelebrate: false };
}

function record(state: InkDictationState, correct: boolean): InkDictationState {
  const question = state.questions[state.index];
  if (!question) return state;
  // wrongTaps = tries that ended in "다시 쓸래요" or "틀렸어요".
  const wrongTaps = (state.attempt === 2 ? 1 : 0) + (correct ? 0 : 1);
  const result: QuestionResult = { sentenceId: question.sentence.id, wrongTaps, correct, firstTry: correct && state.attempt === 1, selfChecked: true };
  return { ...state, phase: correct ? 'praised' : 'copy', lastCelebrate: correct, results: [...state.results, result] };
}

/** Invalid or repeated actions return the same state. */
export function inkDictationReducer(state: InkDictationState, action: InkDictationAction): InkDictationState {
  switch (action.type) {
    case 'start':
      if (state.phase !== 'ready') return state;
      return state.questions.length === 0 ? { ...state, phase: 'done' } : { ...state, phase: 'writing' };
    case 'finishWriting':
      return state.phase === 'writing' ? { ...state, phase: 'compare' } : state;
    case 'choose': {
      if (state.phase !== 'compare') return state;
      if (action.choice === 'again') {
        // A second chance only once; on the second try the button does nothing.
        if (state.attempt === 2) return state;
        return { ...state, phase: 'writing', attempt: 2, writeKey: state.writeKey + 1, lastCelebrate: false };
      }
      return record(state, action.choice === 'right');
    }
    case 'copyDone':
      return state.phase === 'copy' ? advance(state) : state;
    case 'next':
      return state.phase === 'praised' ? advance(state) : state;
  }
}

export function currentInkQuestion(state: InkDictationState): InkQuestion | null {
  return state.phase === 'done' || state.phase === 'ready' ? null : (state.questions[state.index] ?? null);
}

/** Outcome of a finished round; null while it is still going (a quit round earns nothing). */
export function inkDictationOutcome(state: InkDictationState): RoundOutcome | null {
  return state.phase === 'done' ? roundOutcome(state.results) : null;
}

/** A round the child judged herself (ADR 0018 5절): every result is marked selfChecked. */
export function isSelfCheckedRound(results: readonly QuestionResult[]): boolean {
  return results.length > 0 && results.every((r) => r.selfChecked === true);
}

/** The result card's three plain counts: right on the first try, right after "다시 쓸래요", ended with "틀렸어요". */
export function selfCheckCounts(results: readonly QuestionResult[]): { right: number; second: number; wrong: number } {
  return {
    right: results.filter((r) => r.firstTry).length,
    second: results.filter((r) => r.correct && !r.firstTry).length,
    wrong: results.filter((r) => !r.correct).length,
  };
}

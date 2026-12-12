/**
 * "듣고 그림 고르기" game logic (first-game-flow.md 2절·4-1·4-2, listen-game.md 설계 메모 2·3절). Pure:
 * no React, no DOM, no Math.random. Randomness comes in as an Rng so the same seed builds the same round.
 */
import type { Word } from '../../data/schema';
import type { Grade } from '../grade';
import { shuffle, type Rng } from '../random';
import { roundOutcome, type QuestionResult, type RoundOutcome } from './round';

export type { QuestionResult } from './round';

/**
 * How the wrong choices that are NOT "confusing" are filled (grade-levels.md 2절, ADR 0012 4절).
 * - easy (1학년): words that look and sound least like the answer first
 * - random (2~6학년): any word of the pack
 */
export type RestStrategy = 'easy' | 'random';

export interface ListenConfig {
  readonly questionCount: number;
  readonly choiceCount: number;
  /** Wrong taps on one question before the answer is revealed and the game moves on. */
  readonly maxAttempts: number;
  /** Whole percent (0~100) of the round's wrong-choice slots filled with "confusing" words first. */
  readonly similarPercent: number;
  readonly rest: RestStrategy;
}

/** grade-levels.md 2절 (hypotheses, tuned after launch): questions 6/8/10/10/12/12, choices 3/4/4/4/4/5. */
export const LISTEN_CONFIG: Readonly<Record<Grade, ListenConfig>> = {
  1: { questionCount: 6, choiceCount: 3, maxAttempts: 2, similarPercent: 0, rest: 'easy' },
  2: { questionCount: 8, choiceCount: 4, maxAttempts: 2, similarPercent: 20, rest: 'random' },
  3: { questionCount: 10, choiceCount: 4, maxAttempts: 2, similarPercent: 40, rest: 'random' },
  4: { questionCount: 10, choiceCount: 4, maxAttempts: 2, similarPercent: 60, rest: 'random' },
  5: { questionCount: 12, choiceCount: 4, maxAttempts: 2, similarPercent: 70, rest: 'random' },
  6: { questionCount: 12, choiceCount: 5, maxAttempts: 2, similarPercent: 80, rest: 'random' },
};

/**
 * "Confusing" slots of a whole round: ceil(questions x (choices - 1) x percent / 100), integer math.
 * Rounded up over the round, not per question, so grade 3 and 4 differ (ADR 0012 4절).
 */
export function similarSlotCount(config: ListenConfig): number {
  return Math.ceil((config.questionCount * (config.choiceCount - 1) * config.similarPercent) / 100);
}

/** Splits `total` slots over `questions` questions as evenly as possible; rng picks who gets the extra one. */
export function splitSimilarSlots(total: number, questions: number, rng: Rng): number[] {
  const base = Math.floor(total / questions);
  const counts = Array.from({ length: questions }, () => base);
  const extra = total - base * questions;
  shuffle(
    Array.from({ length: questions }, (_, i) => i),
    rng,
  )
    .slice(0, extra)
    .forEach((i) => {
      counts[i] = (counts[i] ?? 0) + 1;
    });
  return counts;
}

export interface ListenQuestion {
  readonly answer: Word;
  /** Includes the answer, in display order. */
  readonly choices: readonly Word[];
}

/** Words a picture game can use: pictureOk with an emoji. */
export function listenEligible(words: readonly Word[]): Word[] {
  return words.filter((w) => w.pictureOk && typeof w.emoji === 'string' && w.emoji.length > 0);
}

export type CreateRoundResult =
  | { readonly ok: true; readonly questions: readonly ListenQuestion[] }
  | { readonly ok: false; readonly reason: 'not_enough_words' };

export interface CreateRoundInput {
  /** Words of the chosen pack. Answers come only from here. */
  readonly packWords: readonly Word[];
  /**
   * Words of other packs. Only words of the pack's own grade are used: as wrong choices after the pack runs out,
   * and as extra answers when the pack has fewer picture words than questions (e.g. a jobs pack whose emoji are all ZWJ).
   */
  readonly otherWords?: readonly Word[];
  readonly config: ListenConfig;
  readonly rng: Rng;
}

const spelling = (w: Word) => w.word.trim().toLowerCase();
const meaning = (w: Word) => w.meaningKo.trim();

/**
 * Two words must never share one question: same id, same spelling (homographs), same picture,
 * or the same Korean meaning (synonyms, ADR 0008 / first-game-flow.md 4-1).
 */
export function wordsClash(a: Word, b: Word): boolean {
  return a.id === b.id || spelling(a) === spelling(b) || a.emoji === b.emoji || meaning(a) === meaning(b);
}

/** How alike two words look or are known to be confused. Higher = more alike. */
export function similarity(a: Word, b: Word): number {
  const sa = spelling(a);
  const sb = spelling(b);
  let score = 0;
  if ((a.distractors ?? []).includes(b.id) || (b.distractors ?? []).includes(a.id)) score += 4;
  if (sa[0] === sb[0]) score += 1;
  if (sa[sa.length - 1] === sb[sb.length - 1]) score += 1;
  if (Math.abs(sa.length - sb.length) <= 1) score += 1;
  return score;
}

/** Candidates in preference order. Shuffling first makes ties random but seed-stable (sort is stable). */
function orderCandidates(answer: Word, candidates: readonly Word[], strategy: RestStrategy | 'similar', rng: Rng): Word[] {
  const shuffled = shuffle(candidates, rng);
  if (strategy === 'random') return shuffled;
  const sign = strategy === 'similar' ? -1 : 1;
  return shuffled
    .map((word) => ({ word, score: similarity(answer, word) }))
    .sort((x, y) => sign * (x.score - y.score))
    .map((x) => x.word);
}

/** Adds up to `count` pool words to `chosen` (in order), skipping clashes. */
function takeFrom(answer: Word, pool: readonly Word[], chosen: Word[], count: number): void {
  const target = chosen.length + count;
  for (const candidate of pool) {
    if (chosen.length >= target) return;
    if (wordsClash(answer, candidate) || chosen.some((c) => wordsClash(c, candidate))) continue;
    chosen.push(candidate);
  }
}

function assertConfig(config: ListenConfig): void {
  const positive = (n: number) => Number.isSafeInteger(n) && n >= 1;
  if (!positive(config.questionCount) || !positive(config.maxAttempts) || !positive(config.choiceCount) || config.choiceCount < 2 ||
    !Number.isSafeInteger(config.similarPercent) || config.similarPercent < 0 || config.similarPercent > 100) {
    throw new RangeError('invalid listen config');
  }
}

/**
 * Builds one round. Every answer is a different word of the pack (no repeats in a round), choices are
 * distinct, never clash (wordsClash), and the answer position is random.
 * A pack with fewer picture words than questions is topped up with picture words of other packs of the same grade
 * (never another grade). Fails with not_enough_words when even that is not enough, or the choices
 * cannot be filled even with same-grade words from other packs.
 */
export function createListenRound(input: CreateRoundInput): CreateRoundResult {
  const { config, rng } = input;
  assertConfig(config);
  const pack = listenEligible(input.packWords);
  const packIds = new Set(pack.map((w) => w.id));
  const others = listenEligible(input.otherWords ?? []).filter((w) => !packIds.has(w.id));

  let answerPool = pack;
  if (pack.length < config.questionCount) {
    // Short pack: fill up with same-grade picture words of other packs. The pack's grade comes from its own words.
    const grade = input.packWords[0]?.grade;
    const extra: Word[] = [];
    for (const candidate of grade === undefined ? [] : shuffle(others.filter((w) => w.grade === grade), rng)) {
      if (pack.length + extra.length >= config.questionCount) break;
      if ([...pack, ...extra].some((w) => wordsClash(w, candidate))) continue;
      extra.push(candidate);
    }
    answerPool = [...pack, ...extra];
    if (answerPool.length < config.questionCount) return { ok: false, reason: 'not_enough_words' };
  }

  const answers = shuffle(answerPool, rng).slice(0, config.questionCount);
  const slots = splitSimilarSlots(similarSlotCount(config), config.questionCount, rng);
  const questions: ListenQuestion[] = [];
  for (const [i, answer] of answers.entries()) {
    const sameGradeOthers = others.filter((w) => w.grade === answer.grade);
    const wanted = config.choiceCount - 1;
    const chosen: Word[] = [];
    // 1) "confusing" words first (curated pairs, then look-alikes); too few -> the rest fills in.
    const similarPool = [
      ...orderCandidates(answer, pack, 'similar', rng),
      ...orderCandidates(answer, sameGradeOthers, 'similar', rng),
    ];
    takeFrom(answer, similarPool, chosen, slots[i] ?? 0);
    // 2) everything else by the grade's rest strategy.
    const restPool = [
      ...orderCandidates(answer, pack, config.rest, rng),
      ...orderCandidates(answer, sameGradeOthers, config.rest, rng),
    ];
    takeFrom(answer, restPool, chosen, wanted - chosen.length);
    if (chosen.length !== wanted) return { ok: false, reason: 'not_enough_words' };
    questions.push({ answer, choices: shuffle([answer, ...chosen], rng) });
  }
  return { ok: true, questions };
}

/* ---------- Round progress (reducer, ADR 0005) ---------- */

export type ListenPhase = 'ready' | 'asking' | 'feedback' | 'done';
export type ListenFeedback = 'correct' | 'retry' | 'reveal';

export interface ListenState {
  readonly phase: ListenPhase;
  readonly questions: readonly ListenQuestion[];
  readonly index: number;
  /** Wrong taps on the current question. */
  readonly attempts: number;
  /** Wrong choices already tapped on the current question (dimmed, no longer tappable). */
  readonly wrongChoiceIds: readonly string[];
  readonly lastFeedback: ListenFeedback | null;
  readonly results: readonly QuestionResult[];
}

export type ListenAction =
  | { readonly type: 'start' }
  | { readonly type: 'choose'; readonly wordId: string }
  /** Feedback animation finished: next question, or done after the last one. */
  | { readonly type: 'next' };

export function createListenState(questions: readonly ListenQuestion[]): ListenState {
  return { phase: 'ready', questions, index: 0, attempts: 0, wrongChoiceIds: [], lastFeedback: null, results: [] };
}

export function currentQuestion(state: ListenState): ListenQuestion | null {
  return state.phase === 'asking' || state.phase === 'feedback' ? (state.questions[state.index] ?? null) : null;
}

function choose(state: ListenState, wordId: string, config: ListenConfig): ListenState {
  if (state.phase !== 'asking') return state;
  const question = state.questions[state.index];
  if (!question || state.wrongChoiceIds.includes(wordId)) return state;
  if (!question.choices.some((c) => c.id === wordId)) return state;

  if (wordId === question.answer.id) {
    const result: QuestionResult = {
      wordId,
      wrongTaps: state.attempts,
      correct: true,
      firstTry: state.attempts === 0,
    };
    return { ...state, phase: 'feedback', lastFeedback: 'correct', results: [...state.results, result] };
  }

  const attempts = state.attempts + 1;
  const wrongChoiceIds = [...state.wrongChoiceIds, wordId];
  if (attempts >= config.maxAttempts) {
    const result: QuestionResult = { wordId: question.answer.id, wrongTaps: attempts, correct: false, firstTry: false };
    return {
      ...state,
      phase: 'feedback',
      attempts,
      wrongChoiceIds,
      lastFeedback: 'reveal',
      results: [...state.results, result],
    };
  }
  return { ...state, attempts, wrongChoiceIds, lastFeedback: 'retry' };
}

/** Wrap for useReducer: `(s, a) => listenReducer(s, a, config)`. Invalid or repeated actions return the same state. */
export function listenReducer(state: ListenState, action: ListenAction, config: ListenConfig): ListenState {
  switch (action.type) {
    case 'start':
      if (state.phase !== 'ready') return state;
      return state.questions.length === 0 ? { ...state, phase: 'done' } : { ...state, phase: 'asking' };
    case 'choose':
      return choose(state, action.wordId, config);
    case 'next': {
      if (state.phase !== 'feedback') return state;
      const index = state.index + 1;
      if (index >= state.questions.length) return { ...state, phase: 'done', lastFeedback: null };
      return { ...state, phase: 'asking', index, attempts: 0, wrongChoiceIds: [], lastFeedback: null };
    }
  }
}

/* ---------- Round outcome (result screen, T15) ---------- */

/** Same shape for every game (ADR 0013 1절). */
export type ListenOutcome = RoundOutcome;

/** Outcome of a finished round; null while the round is still going (a quit round earns nothing). */
export function listenOutcome(state: ListenState): ListenOutcome | null {
  return state.phase === 'done' ? roundOutcome(state.results) : null;
}

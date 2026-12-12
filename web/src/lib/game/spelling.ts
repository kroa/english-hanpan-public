/**
 * "철자 퍼즐" game logic (spelling-game.md 2~5절, ADR 0013 7절). Pure: no React, no DOM, no Math.random. Randomness comes
 * in as an Rng so the same seed builds the same round. Stars, "다 맞힘" and the word lists come from `roundOutcome`.
 */
import type { Word } from '../../data/schema';
import type { Grade } from '../grade';
import { shuffle, type Rng } from '../random';
import { decoyLetters, letterWordOk, planBlanks, widenedRanges } from './letters';
import { roundOutcome, type QuestionResult, type RoundOutcome } from './round';

export interface SpellingConfig {
  readonly questionCount: number;
  readonly minLength: number;
  readonly maxLength: number;
  /** Most letters the child places; the rest are filled in from the front. */
  readonly maxBlanks: number;
  /** The first letter is always filled in (1~3학년). */
  readonly fixFirst: boolean;
  /** Extra tiles that are not in the word. */
  readonly extraTiles: number;
  /** Hints per question; Infinity = unlimited. */
  readonly hints: number;
  /** The Korean meaning shows on the question (3학년 and up). */
  readonly showMeaning: boolean;
}

/** spelling-game.md 2절 (hypotheses, tuned after launch): questions 5/6/8/8/10/10, hints ∞/∞/3/3/2/1. */
export const SPELLING_CONFIG: Readonly<Record<Grade, SpellingConfig>> = {
  1: { questionCount: 5, minLength: 3, maxLength: 3, maxBlanks: 2, fixFirst: true, extraTiles: 0, hints: Infinity, showMeaning: false },
  2: { questionCount: 6, minLength: 3, maxLength: 4, maxBlanks: 3, fixFirst: true, extraTiles: 0, hints: Infinity, showMeaning: false },
  3: { questionCount: 8, minLength: 4, maxLength: 5, maxBlanks: 4, fixFirst: true, extraTiles: 1, hints: 3, showMeaning: true },
  4: { questionCount: 8, minLength: 4, maxLength: 6, maxBlanks: 5, fixFirst: false, extraTiles: 2, hints: 3, showMeaning: true },
  5: { questionCount: 10, minLength: 5, maxLength: 7, maxBlanks: 6, fixFirst: false, extraTiles: 2, hints: 2, showMeaning: true },
  6: { questionCount: 10, minLength: 5, maxLength: 9, maxBlanks: 99, fixFirst: false, extraTiles: 3, hints: 1, showMeaning: true },
};

/** The 3rd wrong tap lights the right tile (no hint used); the 4th shows the answer (spelling-game.md 5절). */
export const GLOW_AT_WRONG = 3;
export const REVEAL_AT_WRONG = 4;

export interface Tile {
  readonly id: string;
  readonly letter: string;
}

export interface SpellingQuestion {
  readonly answer: Word;
  /** The word's letters. */
  readonly letters: readonly string[];
  /** Letters filled in from the front. */
  readonly prefilled: number;
  /** One tile per blank plus the extra tiles, shuffled. */
  readonly tiles: readonly Tile[];
}

/** Words that can be spelled: picture + emoji + a-z only (no space, hyphen, apostrophe, capital). */
export function spellingEligible(words: readonly Word[]): Word[] {
  return words.filter(letterWordOk);
}

export type CreateSpellingResult =
  | { readonly ok: true; readonly questions: readonly SpellingQuestion[] }
  | { readonly ok: false; readonly reason: 'not_enough_words' };

export interface CreateSpellingInput {
  /** Words of the chosen pack. Answers come from here first. */
  readonly packWords: readonly Word[];
  /** Words of other packs; only words of the pack's own grade top the round up. */
  readonly otherWords?: readonly Word[];
  readonly config: SpellingConfig;
  readonly rng: Rng;
}

function buildQuestion(answer: Word, config: SpellingConfig, rng: Rng): SpellingQuestion {
  const letters = Array.from(answer.word);
  const { prefilled } = planBlanks(letters.length, config.maxBlanks, config.fixFirst);
  const needed = letters.slice(prefilled);
  const all = [...needed, ...decoyLetters(answer.word, config.extraTiles, rng)];
  const tiles = shuffle(
    all.map((letter, i) => ({ id: `t${String(i)}`, letter })),
    rng,
  );
  return { answer, letters, prefilled, tiles };
}

/**
 * One round. Every answer is a different word with a different picture; only words whose length is in the grade's range
 * (spelling-game.md 3절), widened one step at a time when the pack and its grade's other packs are too short.
 */
export function createSpellingRound(input: CreateSpellingInput): CreateSpellingResult {
  const { config, rng } = input;
  const grade = input.packWords[0]?.grade;
  const own = spellingEligible(input.packWords);
  const packIds = new Set(own.map((w) => w.id));
  const others = spellingEligible(input.otherWords ?? []).filter((w) => !packIds.has(w.id) && w.grade === grade);

  const base = { min: config.minLength, max: config.maxLength };
  const inBase = (w: Word) => w.word.length >= base.min && w.word.length <= base.max;
  for (const range of widenedRanges(base)) {
    const inRange = (w: Word) => w.word.length >= range.min && w.word.length <= range.max;
    const seen = new Set<string>();
    const picked: Word[] = [];
    // The grade's own range first (the pack, then the grade's other packs), only then the widened lengths.
    const own1 = own.filter(inRange);
    const oth1 = others.filter(inRange);
    const order = [
      ...shuffle(own1.filter(inBase), rng),
      ...shuffle(oth1.filter(inBase), rng),
      ...shuffle(own1.filter((w) => !inBase(w)), rng),
      ...shuffle(oth1.filter((w) => !inBase(w)), rng),
    ];
    for (const w of order) {
      if (picked.length >= config.questionCount) break;
      if (seen.has(w.id) || seen.has(`e:${w.emoji ?? ''}`)) continue;
      seen.add(w.id);
      seen.add(`e:${w.emoji ?? ''}`);
      picked.push(w);
    }
    if (picked.length >= config.questionCount) {
      return { ok: true, questions: picked.map((w) => buildQuestion(w, config, rng)) };
    }
  }
  return { ok: false, reason: 'not_enough_words' };
}

/* ---------- Round progress (reducer) ---------- */

export type SpellingPhase = 'ready' | 'asking' | 'feedback' | 'done';
export type SpellingFeedback = 'correct' | 'wrong' | 'reveal';

export interface SpellingState {
  readonly phase: SpellingPhase;
  readonly questions: readonly SpellingQuestion[];
  readonly index: number;
  /** Tile id placed in each blank (null = still empty), in blank order. */
  readonly slots: readonly (string | null)[];
  /** Wrong taps on this question. */
  readonly wrongTaps: number;
  /** Wrong tiles already counted for the blank being filled (a repeat tap on the same tile counts once). */
  readonly wrongTileIds: readonly string[];
  readonly hintsUsed: number;
  /** The tile that should glow now (a hint, or the 3rd wrong tap). `key` changes with each new glow. */
  readonly glow: { readonly tileId: string; readonly key: number } | null;
  readonly glowCount: number;
  /** The last wrong tile, for the shake. */
  readonly lastWrong: { readonly tileId: string; readonly key: number } | null;
  readonly lastFeedback: SpellingFeedback | null;
  readonly results: readonly QuestionResult[];
}

export type SpellingAction =
  | { readonly type: 'start' }
  | { readonly type: 'tile'; readonly tileId: string }
  | { readonly type: 'hint' }
  /** Feedback finished: next question, or done after the last one. */
  | { readonly type: 'next' };

function emptySlots(q: SpellingQuestion | undefined): (string | null)[] {
  return q ? Array.from({ length: q.letters.length - q.prefilled }, () => null) : [];
}

export function createSpellingState(questions: readonly SpellingQuestion[]): SpellingState {
  return {
    phase: 'ready',
    questions,
    index: 0,
    slots: emptySlots(questions[0]),
    wrongTaps: 0,
    wrongTileIds: [],
    hintsUsed: 0,
    glow: null,
    glowCount: 0,
    lastWrong: null,
    lastFeedback: null,
    results: [],
  };
}

export function currentSpellingQuestion(state: SpellingState): SpellingQuestion | null {
  return state.phase === 'asking' || state.phase === 'feedback' ? (state.questions[state.index] ?? null) : null;
}

/** Position (in blank order) of the first empty blank, or -1 when all are filled. */
export function nextBlank(slots: readonly (string | null)[]): number {
  return slots.findIndex((s) => s === null);
}

/** Letter the next blank needs. */
export function expectedLetter(question: SpellingQuestion, slots: readonly (string | null)[]): string | null {
  const at = nextBlank(slots);
  return at < 0 ? null : (question.letters[question.prefilled + at] ?? null);
}

/** A free tile showing the letter the next blank needs. */
export function answerTile(question: SpellingQuestion, slots: readonly (string | null)[]): Tile | null {
  const letter = expectedLetter(question, slots);
  return question.tiles.find((t) => t.letter === letter && !slots.includes(t.id)) ?? null;
}

function finishQuestion(state: SpellingState, slots: readonly (string | null)[], revealed: boolean, extra: Partial<SpellingState>): SpellingState {
  const question = state.questions[state.index];
  if (!question) return state;
  const result: QuestionResult = {
    wordId: question.answer.id,
    wrongTaps: extra.wrongTaps ?? state.wrongTaps,
    correct: !revealed,
    firstTry: !revealed && (extra.wrongTaps ?? state.wrongTaps) === 0,
  };
  return {
    ...state,
    ...extra,
    slots,
    phase: 'feedback',
    lastFeedback: revealed ? 'reveal' : 'correct',
    glow: null,
    results: [...state.results, result],
  };
}

function tapTile(state: SpellingState, tileId: string): SpellingState {
  if (state.phase !== 'asking') return state;
  const question = state.questions[state.index];
  const tile = question?.tiles.find((t) => t.id === tileId);
  if (!question || !tile || state.slots.includes(tileId)) return state;
  const at = nextBlank(state.slots);
  if (at < 0) return state;

  if (tile.letter === expectedLetter(question, state.slots)) {
    const slots = state.slots.map((s, i) => (i === at ? tileId : s));
    const base = { wrongTileIds: [], glow: null };
    if (nextBlank(slots) < 0) return finishQuestion(state, slots, false, base);
    return { ...state, ...base, slots, lastFeedback: null };
  }

  // Wrong letter: the same tile tapped again for the same blank counts once.
  if (state.wrongTileIds.includes(tileId)) return state;
  const wrongTaps = state.wrongTaps + 1;
  const wrongTileIds = [...state.wrongTileIds, tileId];
  const lastWrong = { tileId, key: (state.lastWrong?.key ?? 0) + 1 };

  if (wrongTaps >= REVEAL_AT_WRONG) {
    // Show the answer: every empty blank gets its tile, left to right.
    const slots = [...state.slots];
    const used = new Set(slots.filter((s): s is string => s !== null));
    for (const [i, s] of slots.entries()) {
      if (s !== null) continue;
      const letter = question.letters[question.prefilled + i];
      const free = question.tiles.find((t) => t.letter === letter && !used.has(t.id));
      if (free) {
        slots[i] = free.id;
        used.add(free.id);
      }
    }
    return finishQuestion(state, slots, true, { wrongTaps, wrongTileIds, lastWrong });
  }

  let glow = state.glow;
  let glowCount = state.glowCount;
  if (wrongTaps === GLOW_AT_WRONG) {
    const right = answerTile(question, state.slots);
    if (right) {
      glowCount += 1;
      glow = { tileId: right.id, key: glowCount };
    }
  }
  return { ...state, wrongTaps, wrongTileIds, lastWrong, glow, glowCount, lastFeedback: 'wrong' };
}

function applyHint(state: SpellingState, config: SpellingConfig): SpellingState {
  if (state.phase !== 'asking' || state.hintsUsed >= config.hints) return state;
  const question = state.questions[state.index];
  const right = question ? answerTile(question, state.slots) : null;
  if (!right) return state;
  const glowCount = state.glowCount + 1;
  return { ...state, hintsUsed: state.hintsUsed + 1, glow: { tileId: right.id, key: glowCount }, glowCount };
}

/** Wrap for useReducer: `(s, a) => spellingReducer(s, a, config)`. Invalid or repeated actions return the same state. */
export function spellingReducer(state: SpellingState, action: SpellingAction, config: SpellingConfig): SpellingState {
  switch (action.type) {
    case 'start':
      if (state.phase !== 'ready') return state;
      return state.questions.length === 0 ? { ...state, phase: 'done' } : { ...state, phase: 'asking' };
    case 'tile':
      return tapTile(state, action.tileId);
    case 'hint':
      return applyHint(state, config);
    case 'next': {
      if (state.phase !== 'feedback') return state;
      const index = state.index + 1;
      const next = state.questions[index];
      if (!next) return { ...state, phase: 'done', lastFeedback: null, glow: null };
      return {
        ...state,
        phase: 'asking',
        index,
        slots: emptySlots(next),
        wrongTaps: 0,
        wrongTileIds: [],
        hintsUsed: 0,
        glow: null,
        lastWrong: null,
        lastFeedback: null,
      };
    }
  }
}

/** Hints left on this question (Infinity = unlimited). */
export function hintsLeft(state: SpellingState, config: SpellingConfig): number {
  return Math.max(0, config.hints - state.hintsUsed);
}

/** Outcome of a finished round; null while the round is still going (a quit round earns nothing). */
export function spellingOutcome(state: SpellingState): RoundOutcome | null {
  return state.phase === 'done' ? roundOutcome(state.results) : null;
}

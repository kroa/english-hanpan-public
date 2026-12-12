/**
 * Sentence dictation: grade settings, question shape, and the keyboard mode's try/reveal reducer and scoring
 * (dictation-game.md 6·6-1절, ADR 0018 7절). Pure: no React, no DOM, no Math.random. Building a round is in dictationRound.ts;
 * the handwriting self-check is dictationInk.ts. The keyboard mode is the grades 3~6 alternative (a drawn keyboard; the
 * child never types into a text field). What the child typed is never stored: only each question's result leaves here.
 */
import type { DictationSentence } from '../../data/dictationSchema';
import { SENTENCES_PER_ROUND } from '../../data/dictationSchema';
import type { Grade } from '../grade';
import { roundOutcome, type QuestionResult, type RoundOutcome } from './round';

export interface DictationConfig {
  /** Sentences per round (1~2학년 5, 3~6학년 6). */
  readonly questionCount: number;
  /** Keyboard mode: hints per sentence. */
  readonly hints: number;
  /** Keyboard mode, grade 6: capitals, `I`, commas and the end mark are part of the answer. */
  readonly strict: boolean;
  /** The keyboard alternative can be chosen (grades 3~6, ADR 0018 9절). */
  readonly keyboard: boolean;
  /** The picture (emoji) shows after the answer (grades 1~4). */
  readonly showPicture: boolean;
  /** The Korean meaning shows after the answer (grade 3 and up). */
  readonly showMeaning: boolean;
  /** "끊어 듣기" button: always (1~2학년) or only after the sentence failed to play (3학년 이상). */
  readonly chunks: 'always' | 'on_failure';
}

/** dictation-game.md 2절 table (hypotheses, tuned after launch). Grades 3~4 type like grade 5 (capitals and marks not checked). */
export const DICTATION_CONFIG: Readonly<Record<Grade, DictationConfig>> = {
  1: { questionCount: SENTENCES_PER_ROUND[1], hints: 0, strict: false, keyboard: false, showPicture: true, showMeaning: false, chunks: 'always' },
  2: { questionCount: SENTENCES_PER_ROUND[2], hints: 0, strict: false, keyboard: false, showPicture: true, showMeaning: false, chunks: 'always' },
  3: { questionCount: SENTENCES_PER_ROUND[3], hints: 1, strict: false, keyboard: true, showPicture: true, showMeaning: true, chunks: 'on_failure' },
  4: { questionCount: SENTENCES_PER_ROUND[4], hints: 1, strict: false, keyboard: true, showPicture: true, showMeaning: true, chunks: 'on_failure' },
  5: { questionCount: SENTENCES_PER_ROUND[5], hints: 1, strict: false, keyboard: true, showPicture: false, showMeaning: true, chunks: 'on_failure' },
  6: { questionCount: SENTENCES_PER_ROUND[6], hints: 1, strict: true, keyboard: true, showPicture: false, showMeaning: true, chunks: 'on_failure' },
};

/** Tries per sentence; the second wrong one shows the answer (dictation-game.md 6절). */
export const MAX_ATTEMPTS = 2;

export interface DictationQuestion {
  readonly sentence: DictationSentence;
  /** A sentence from the review list (mixed into the front of the round). */
  readonly review: boolean;
}

/* ---------- Scoring ---------- */

const CURLY = /[‘’ʼ]/g;

/**
 * How a typed sentence is compared (dictation-game.md 6절). Both modes: trimmed, spaces collapsed, curly apostrophes made
 * straight, no space before a mark. Loose (grade 5, and the "almost" check of grade 6): lowercase, no `. , ? !`.
 */
export function normalizeAnswer(text: string, strict = false): string {
  const base = text.replace(CURLY, "'").replace(/\s+/g, ' ').trim().replace(/ ([,.?!])/g, '$1');
  if (strict) return base;
  return base.toLowerCase().replace(/[,.?!]/g, '').replace(/\s+/g, ' ').trim();
}

/** The sentence as the child should write it (grade 6 form). */
export function answerText(sentence: Pick<DictationSentence, 'words' | 'end'>): string {
  return sentence.words.join(' ') + sentence.end;
}

export type SentenceCheck = 'right' | 'almost' | 'wrong';

/**
 * Grade 5 (`strict` false): spelling and word order only. Grade 6: capitals, commas and the end mark too; right spelling
 * and order with only those wrong is 'almost' (the soft "거의 다 왔어" notice, dictation-game.md 6절).
 */
export function checkSentence(typed: string, sentence: Pick<DictationSentence, 'words' | 'end'>, strict: boolean): SentenceCheck {
  const loose = normalizeAnswer(typed) === normalizeAnswer(answerText(sentence));
  if (!strict) return loose ? 'right' : 'wrong';
  if (normalizeAnswer(typed, true) === normalizeAnswer(answerText(sentence), true)) return 'right';
  return loose ? 'almost' : 'wrong';
}

/** What a keyboard slot must hold: grade 6 the card text (+ end mark on the last word), grade 5 the lowercase word. */
export function expectedSlot(sentence: Pick<DictationSentence, 'words' | 'end'>, position: number, strict: boolean): string {
  const word = sentence.words[position] ?? '';
  const last = position === sentence.words.length - 1;
  return strict ? word + (last ? sentence.end : '') : normalizeAnswer(word);
}

function slotRight(typed: string, sentence: Pick<DictationSentence, 'words' | 'end'>, position: number, strict: boolean): boolean {
  return normalizeAnswer(typed, strict) === normalizeAnswer(expectedSlot(sentence, position, strict), strict);
}

/* ---------- Keyboard round progress (reducer) ---------- */

export type DictationPhase = 'ready' | 'asking' | 'feedback' | 'done';
/** 'almost' = grade 6 notice (not a try). */
export type DictationFeedback = 'correct' | 'wrong' | 'reveal' | 'almost';

export interface DictationState {
  readonly phase: DictationPhase;
  readonly questions: readonly DictationQuestion[];
  readonly index: number;
  /** One entry per sentence word: the text typed for that word ('' = empty). */
  readonly line: readonly string[];
  /** The word being typed (line.length = past the last word). */
  readonly cursor: number;
  /** Words fixed by a hint. */
  readonly locked: readonly boolean[];
  /** Wrong tries on this sentence (0..MAX_ATTEMPTS). */
  readonly attempts: number;
  readonly hintsUsed: number;
  /** Grade 6: the "almost" notice was shown for this sentence (it is shown once). */
  readonly almostShown: boolean;
  /** After a wrong try: the words that were wrong, shown shaking until `clearWrong`. */
  readonly wrong: { readonly line: readonly number[] } | null;
  /** A check with empty words: they nudge; it is not a try. `key` changes each time. */
  readonly nudge: { readonly key: number } | null;
  /** The word filled by the last hint (for the glow). */
  readonly hint: { readonly position: number; readonly key: number } | null;
  readonly lastFeedback: DictationFeedback | null;
  readonly results: readonly QuestionResult[];
}

export type DictationAction =
  | { readonly type: 'start' }
  /** One key (a letter; grade 6 also `. , ? ! '`). A space ends the word. */
  | { readonly type: 'key'; readonly key: string }
  /** The last typed (not hinted) letter is removed. */
  | { readonly type: 'erase' }
  | { readonly type: 'hint' }
  /** "확인". */
  | { readonly type: 'submit' }
  /** The wrong words have been shown: empty them. */
  | { readonly type: 'clearWrong' }
  | { readonly type: 'next' };

function freshFor(question: DictationQuestion | undefined) {
  const words = question?.sentence.words.length ?? 0;
  return {
    line: Array.from({ length: words }, () => ''),
    cursor: 0,
    locked: Array.from({ length: words }, () => false),
    attempts: 0,
    hintsUsed: 0,
    almostShown: false,
    wrong: null,
    nudge: null,
    hint: null,
  };
}

export function createDictationState(questions: readonly DictationQuestion[]): DictationState {
  return { phase: 'ready', questions, index: 0, ...freshFor(questions[0]), lastFeedback: null, results: [] };
}

/**
 * The child switched from handwriting to the keyboard mid-round (ADR 0018 9절): the finished sentences keep their results and
 * the current sentence starts fresh on the keyboard. Past the end: done.
 */
export function resumeDictationState(questions: readonly DictationQuestion[], index: number, results: readonly QuestionResult[]): DictationState {
  const at = Math.max(0, Math.min(index, questions.length));
  const question = questions[at];
  return { phase: question ? 'asking' : 'done', questions, index: at, ...freshFor(question), lastFeedback: null, results };
}

export function currentDictationQuestion(state: DictationState): DictationQuestion | null {
  return state.phase === 'asking' || state.phase === 'feedback' ? (state.questions[state.index] ?? null) : null;
}

/** Index of the first empty word, or -1. */
export function firstEmpty(line: readonly string[]): number {
  return line.findIndex((s) => s === '');
}

function accepting(state: DictationState): boolean {
  return state.phase === 'asking' && state.wrong === null;
}

function finish(state: DictationState, patch: Partial<DictationState>, revealed: boolean, attempts: number): DictationState {
  const question = state.questions[state.index];
  if (!question) return state;
  const result: QuestionResult = { sentenceId: question.sentence.id, wrongTaps: attempts, correct: !revealed, firstTry: !revealed && attempts === 0 };
  return {
    ...state,
    ...patch,
    attempts,
    wrong: null,
    hint: null,
    nudge: null,
    phase: 'feedback',
    lastFeedback: revealed ? 'reveal' : 'correct',
    results: [...state.results, result],
  };
}

function submit(state: DictationState, config: DictationConfig): DictationState {
  if (!accepting(state)) return state;
  const question = state.questions[state.index];
  if (!question) return state;
  if (firstEmpty(state.line) >= 0) return { ...state, nudge: { key: (state.nudge?.key ?? 0) + 1 } };
  const sentence = question.sentence;
  const check = checkSentence(state.line.join(' '), sentence, config.strict);
  if (check === 'right') return finish(state, {}, false, state.attempts);
  if (check === 'almost' && !state.almostShown) return { ...state, almostShown: true, lastFeedback: 'almost', nudge: null };
  const attempts = state.attempts + 1;
  if (attempts >= MAX_ATTEMPTS) {
    const line = sentence.words.map((_, i) => expectedSlot(sentence, i, config.strict));
    return finish(state, { line, cursor: line.length }, true, attempts);
  }
  const wrongLine = state.line.flatMap((w, i) => (slotRight(w, sentence, i, config.strict) ? [] : [i]));
  return { ...state, attempts, wrong: { line: wrongLine }, lastFeedback: 'wrong', nudge: null };
}

/** The first empty, unlocked word at or after `from` (wrapping to the start), or line.length. */
function nextOpen(line: readonly string[], locked: readonly boolean[], from: number): number {
  for (let i = from; i < line.length; i += 1) if (!locked[i] && !line[i]) return i;
  for (let i = 0; i < from && i < line.length; i += 1) if (!locked[i] && !line[i]) return i;
  return line.length;
}

const KEY_LOOSE = /^[a-z ]$/;
const KEY_STRICT = /^[A-Za-z .,?!']$/;

function typeKey(state: DictationState, raw: string, config: DictationConfig): DictationState {
  const key = config.strict ? raw.replace(CURLY, "'") : raw.toLowerCase();
  if (!(config.strict ? KEY_STRICT : KEY_LOOSE).test(key)) return state;
  const line = [...state.line];
  if (key === ' ') {
    const here = state.cursor < line.length ? line[state.cursor] : '';
    if (!here) return state; // a space on an empty word does nothing (spaces never pile up)
    return { ...state, cursor: nextOpen(line, state.locked, state.cursor + 1), nudge: null };
  }
  let at = state.cursor;
  if (at >= line.length || state.locked[at]) at = nextOpen(line, state.locked, 0);
  if (at >= line.length) return state; // every word is written
  line[at] = `${line[at] ?? ''}${key}`;
  return { ...state, line, cursor: at, nudge: null };
}

function erase(state: DictationState): DictationState {
  const line = [...state.line];
  let at = Math.min(state.cursor, line.length - 1);
  // An empty (or locked) word: go back to the last word before it that has typed letters.
  while (at >= 0 && (state.locked[at] || !line[at])) at -= 1;
  if (at < 0) return state;
  line[at] = (line[at] ?? '').slice(0, -1);
  return { ...state, line, cursor: at };
}

function hint(state: DictationState, config: DictationConfig): DictationState {
  if (state.hintsUsed >= config.hints) return state;
  const question = state.questions[state.index];
  if (!question) return state;
  const sentence = question.sentence;
  const at = state.line.findIndex((w, i) => !state.locked[i] && !slotRight(w, sentence, i, config.strict));
  if (at < 0) return state; // nothing left to fix: the hint is kept
  const line = state.line.map((w, i) => (i === at ? expectedSlot(sentence, i, config.strict) : w));
  const locked = state.locked.map((l, i) => l || i === at);
  return {
    ...state,
    line,
    locked,
    cursor: nextOpen(line, locked, at + 1),
    hintsUsed: state.hintsUsed + 1,
    hint: { position: at, key: (state.hint?.key ?? 0) + 1 },
    nudge: null,
  };
}

/** Wrap for useReducer: `(s, a) => dictationReducer(s, a, config)`. Invalid or repeated actions return the same state. */
export function dictationReducer(state: DictationState, action: DictationAction, config: DictationConfig): DictationState {
  switch (action.type) {
    case 'start':
      if (state.phase !== 'ready') return state;
      return state.questions.length === 0 ? { ...state, phase: 'done' } : { ...state, phase: 'asking' };
    case 'key':
      return accepting(state) ? typeKey(state, action.key, config) : state;
    case 'erase':
      return accepting(state) ? erase(state) : state;
    case 'hint':
      return accepting(state) ? hint(state, config) : state;
    case 'submit':
      return submit(state, config);
    case 'clearWrong': {
      const wrong = state.wrong;
      if (state.phase !== 'asking' || wrong === null) return state;
      const line = state.line.map((v, i) => (wrong.line.includes(i) ? '' : v));
      return { ...state, line, cursor: nextOpen(line, state.locked, 0), wrong: null };
    }
    case 'next': {
      if (state.phase !== 'feedback') return state;
      const index = state.index + 1;
      const next = state.questions[index];
      if (!next) return { ...state, phase: 'done', lastFeedback: null, hint: null };
      return { ...state, phase: 'asking', index, ...freshFor(next), lastFeedback: null };
    }
  }
}

/** Hints left on this sentence. */
export function dictationHintsLeft(state: DictationState, config: DictationConfig): number {
  return Math.max(0, config.hints - state.hintsUsed);
}

/** Outcome of a finished round; null while it is still going (a quit round earns nothing). Stars: starsForRound. */
export function dictationOutcome(state: DictationState): RoundOutcome | null {
  return state.phase === 'done' ? roundOutcome(state.results) : null;
}

/**
 * 몽글과 상황 대화: grade rules, turn graph, screen state machine, stars and outcome (ADR 0010 4·5절). Pure:
 * no React, no DOM, no Math.random (choice order comes from an injected Rng). Sound, animation and timers
 * are screen effects, not state.
 */
import type { AnswerChoice, TalkLine, TalkSceneBody, TalkTurn, WrongChoice } from '../../data/talkSchema';
import type { Grade } from '../grade';
import { STAR_THRESHOLDS, type RoundStars } from '../game/stars';
import { shuffle, type Rng } from '../random';

/* ---------- Grade rules (the one place, ADR 0010 4절 table) ---------- */

export interface Range {
  readonly min: number;
  readonly max: number;
}

export interface TalkRule {
  /** Turns on every start→end path. */
  readonly pathTurns: Range;
  /** Choices shown in one turn. */
  readonly choices: Range;
  /** Open turns whose choices lead to different next turns. */
  readonly maxBranches: number;
  /** Distinct word ids seen on every path. */
  readonly minPathWords: number;
  /** Words in one `en` line. */
  readonly maxLineWords: number;
  /** Every choice line needs an emoji. */
  readonly choiceEmoji: boolean;
}

const RULE_12: TalkRule = {
  // 3 turns: 정책 결정 (1 turn felt too short to the child tester).
  pathTurns: { min: 3, max: 3 },
  choices: { min: 2, max: 2 },
  maxBranches: 0,
  minPathWords: 3,
  maxLineWords: 6,
  choiceEmoji: true,
};
const RULE_34: TalkRule = {
  pathTurns: { min: 2, max: 3 },
  choices: { min: 2, max: 3 },
  maxBranches: 0,
  minPathWords: 4,
  maxLineWords: 10,
  choiceEmoji: false,
};
const RULE_56: TalkRule = {
  pathTurns: { min: 4, max: 6 },
  choices: { min: 3, max: 3 },
  maxBranches: 2,
  minPathWords: 5,
  maxLineWords: 14,
  choiceEmoji: false,
};

/** Hypotheses until planning confirms them; change only here (and the ADR table). */
export const TALK_RULES: Readonly<Record<Grade, TalkRule>> = {
  1: RULE_12,
  2: RULE_12,
  3: RULE_34,
  4: RULE_34,
  5: RULE_56,
  6: RULE_56,
};

/** Wrong taps on a single turn before the answer is shown. */
export const MAX_ATTEMPTS = 2;
export const PRACTICE_RANGE: Range = { min: 1, max: 3 };
export const END = 'end';

/* ---------- Turn graph ---------- */

export type ChoiceKind = 'answer' | 'wrong' | 'open';
export interface ShownChoice {
  readonly id: string;
  readonly line: TalkLine;
  readonly kind: ChoiceKind;
}

/** Choices of a turn in data order. */
export function turnChoices(turn: TalkTurn): ShownChoice[] {
  if (turn.kind === 'open') return turn.choices.map((c) => ({ id: c.id, line: c.line, kind: 'open' as const }));
  return [
    { id: turn.answer.id, line: turn.answer.line, kind: 'answer' as const },
    ...turn.wrong.map((w: WrongChoice) => ({ id: w.id, line: w.line, kind: 'wrong' as const })),
  ];
}

/** Choices that move the talk on. */
export function answerChoices(turn: TalkTurn): readonly AnswerChoice[] {
  return turn.kind === 'open' ? turn.choices : [turn.answer];
}

export function findTurn(body: TalkSceneBody, turnId: string): TalkTurn | undefined {
  return body.turns.find((t) => t.id === turnId);
}

/** One step of a path: the turn and the choice that moved it on. */
export interface PathStep {
  readonly turnId: string;
  readonly choiceId: string;
}

export type PathsResult =
  | { readonly ok: true; readonly paths: readonly (readonly PathStep[])[] }
  | { readonly ok: false; readonly reason: 'missing-turn' | 'cycle' | 'too-many' };

/** Safety cap: real scenes have a handful of paths. */
export const MAX_PATHS = 1000;

/**
 * Every start→end path, one per sequence of answer choices. Fails on a missing turn, a cycle, or a graph
 * with more than MAX_PATHS paths.
 */
export function allPaths(body: TalkSceneBody): PathsResult {
  const byId = new Map(body.turns.map((t) => [t.id, t]));
  const paths: PathStep[][] = [];
  const status: { failure: 'missing-turn' | 'cycle' | 'too-many' | null } = { failure: null };
  const walk = (turnId: string, trail: PathStep[], seen: ReadonlySet<string>) => {
    if (status.failure) return;
    if (turnId === END) {
      if (paths.length >= MAX_PATHS) status.failure = 'too-many';
      else paths.push(trail);
      return;
    }
    const turn = byId.get(turnId);
    if (!turn) {
      status.failure = 'missing-turn';
      return;
    }
    if (seen.has(turnId)) {
      status.failure = 'cycle';
      return;
    }
    const nextSeen = new Set(seen).add(turnId);
    for (const choice of answerChoices(turn)) walk(choice.next, [...trail, { turnId, choiceId: choice.id }], nextSeen);
  };
  walk(body.start, [], new Set());
  return status.failure ? { ok: false, reason: status.failure } : { ok: true, paths };
}

/** Turns on the longest path (the progress dots use it, 정책 결정: 최장 경로 기준). 0 when the graph is broken. */
export function longestPathTurns(body: TalkSceneBody): number {
  const result = allPaths(body);
  return result.ok ? Math.max(0, ...result.paths.map((p) => p.length)) : 0;
}

/**
 * Word ids seen along a path, first-seen order, no duplicates: Mongle's line, every choice line, and the
 * reply of the choice that moved the turn on.
 */
export function pathWordIds(body: TalkSceneBody, path: readonly PathStep[]): string[] {
  const out = new Set<string>();
  const add = (line: TalkLine | undefined) => {
    for (const id of line?.wordIds ?? []) out.add(id);
  };
  for (const step of path) {
    const turn = findTurn(body, step.turnId);
    if (!turn) continue;
    add(turn.mongle);
    for (const c of turnChoices(turn)) add(c.line);
    add(answerChoices(turn).find((c) => c.id === step.choiceId)?.reply);
  }
  return [...out];
}

/* ---------- Screen state machine (ADR 0010 5절) ---------- */

export type TalkPhase = 'intro' | 'turn' | 'feedback' | 'practice' | 'done';
export type TalkFeedback = 'correct' | 'retry' | 'reveal';

export interface TalkPathEntry {
  readonly turnId: string;
  readonly chosenId: string;
  readonly firstTry: boolean;
}

export interface TalkState {
  readonly scene: TalkSceneBody;
  readonly phase: TalkPhase;
  readonly turnId: string;
  /** Wrong taps on the current turn. */
  readonly attempts: number;
  /** Wrong choices tapped on the current turn (dimmed, no longer tappable). */
  readonly wrongChoiceIds: readonly string[];
  readonly lastFeedback: TalkFeedback | null;
  /** Finished turns in order. */
  readonly path: readonly TalkPathEntry[];
  readonly practiceIndex: number;
  /** One per practice line: true = "했어요", false = skipped or not reached yet. */
  readonly practiced: readonly boolean[];
  /** Display order of every turn's choice ids, shuffled once at creation. */
  readonly order: Readonly<Record<string, readonly string[]>>;
}

export type TalkAction =
  | { readonly type: 'start' }
  | { readonly type: 'choose'; readonly choiceId: string }
  /** Feedback finished: next turn, or the first practice line after the last turn. */
  | { readonly type: 'next' }
  | { readonly type: 'practiced' }
  | { readonly type: 'skip' };

export function createTalkState(scene: TalkSceneBody, rng: Rng): TalkState {
  const order: Record<string, readonly string[]> = {};
  for (const turn of scene.turns) order[turn.id] = shuffle(turnChoices(turn), rng).map((c) => c.id);
  return {
    scene,
    phase: 'intro',
    turnId: scene.start,
    attempts: 0,
    wrongChoiceIds: [],
    lastFeedback: null,
    path: [],
    practiceIndex: 0,
    practiced: scene.practice.map(() => false),
    order,
  };
}

/** The turn on screen (turn or feedback phase), else null. */
export function currentTurn(state: TalkState): TalkTurn | null {
  if (state.phase !== 'turn' && state.phase !== 'feedback') return null;
  return findTurn(state.scene, state.turnId) ?? null;
}

/** Choices of the current turn in their shuffled display order. */
export function shownChoices(state: TalkState): ShownChoice[] {
  const turn = currentTurn(state);
  if (!turn) return [];
  const byId = new Map(turnChoices(turn).map((c) => [c.id, c]));
  return (state.order[turn.id] ?? []).flatMap((id) => {
    const c = byId.get(id);
    return c ? [c] : [];
  });
}

/** The choice that moved the current turn on (feedback phase): the picked answer, or the revealed one. */
export function movingChoice(state: TalkState): AnswerChoice | null {
  const turn = currentTurn(state);
  const entry = state.path.at(-1);
  if (!turn || state.phase !== 'feedback' || entry?.turnId !== turn.id) return null;
  return answerChoices(turn).find((c) => c.id === entry.chosenId) ?? null;
}

function choose(state: TalkState, choiceId: string): TalkState {
  if (state.phase !== 'turn') return state;
  const turn = currentTurn(state);
  if (!turn || state.wrongChoiceIds.includes(choiceId)) return state;
  const choice = turnChoices(turn).find((c) => c.id === choiceId);
  if (!choice) return state;

  if (choice.kind !== 'wrong') {
    // open turns always count as right on the first try
    const entry: TalkPathEntry = { turnId: turn.id, chosenId: choiceId, firstTry: state.attempts === 0 };
    return { ...state, phase: 'feedback', lastFeedback: 'correct', path: [...state.path, entry] };
  }
  const attempts = state.attempts + 1;
  const wrongChoiceIds = [...state.wrongChoiceIds, choiceId];
  if (attempts >= MAX_ATTEMPTS && turn.kind === 'single') {
    const entry: TalkPathEntry = { turnId: turn.id, chosenId: turn.answer.id, firstTry: false };
    return { ...state, phase: 'feedback', attempts, wrongChoiceIds, lastFeedback: 'reveal', path: [...state.path, entry] };
  }
  return { ...state, attempts, wrongChoiceIds, lastFeedback: 'retry' };
}

function next(state: TalkState): TalkState {
  if (state.phase !== 'feedback') return state;
  const moved = movingChoice(state);
  if (!moved) return state;
  const reset = { attempts: 0, wrongChoiceIds: [], lastFeedback: null } as const;
  if (moved.next !== END) return { ...state, ...reset, phase: 'turn', turnId: moved.next };
  return { ...state, ...reset, phase: state.scene.practice.length > 0 ? 'practice' : 'done', practiceIndex: 0 };
}

function practiceStep(state: TalkState, done: boolean): TalkState {
  if (state.phase !== 'practice') return state;
  const practiced = state.practiced.map((p, i) => (i === state.practiceIndex ? done : p));
  const practiceIndex = state.practiceIndex + 1;
  if (practiceIndex >= state.scene.practice.length) return { ...state, practiced, phase: 'done' };
  return { ...state, practiced, practiceIndex };
}

/** Wrap for useReducer. Invalid or repeated actions return the same state. */
export function talkReducer(state: TalkState, action: TalkAction): TalkState {
  switch (action.type) {
    case 'start':
      if (state.phase !== 'intro') return state;
      return findTurn(state.scene, state.turnId) ? { ...state, phase: 'turn' } : state;
    case 'choose':
      return choose(state, action.choiceId);
    case 'next':
      return next(state);
    case 'practiced':
      return practiceStep(state, true);
    case 'skip':
      return practiceStep(state, false);
  }
}

/** The line a practice entry replays: what the child said in that turn (picked, or shown on reveal). */
export function practiceLine(state: TalkState, index: number): TalkLine | null {
  const practice = state.scene.practice[index];
  if (!practice) return null;
  const entry = state.path.find((p) => p.turnId === practice.turnId);
  const turn = findTurn(state.scene, practice.turnId);
  if (!entry || !turn) return null;
  return answerChoices(turn).find((c) => c.id === entry.chosenId)?.line ?? null;
}

/* ---------- Stars and outcome ---------- */

export interface TalkStarsInput {
  /** Turns played. */
  readonly turns: number;
  /** Turns answered right on the first try. */
  readonly firstTry: number;
  readonly practiceTotal: number;
  /** "했어요" taps. */
  readonly practiceDone: number;
}

const count = (n: number) => Number.isSafeInteger(n) && n >= 0;

/**
 * 1 for finishing + 1 when first-try accuracy reaches STAR_THRESHOLDS.three (integer compare)
 * + 1 when every practice line was done.
 */
export function talkStars({ turns, firstTry, practiceTotal, practiceDone }: TalkStarsInput): RoundStars {
  if (!count(turns) || !count(firstTry) || firstTry > turns) throw new RangeError('firstTry must be 0..turns');
  if (!count(practiceTotal) || !count(practiceDone) || practiceDone > practiceTotal) {
    throw new RangeError('practiceDone must be 0..practiceTotal');
  }
  const accurate = firstTry * 100 >= turns * STAR_THRESHOLDS.three ? 1 : 0;
  const practiced = practiceDone === practiceTotal ? 1 : 0;
  return (1 + accurate + practiced) as RoundStars;
}

export interface TalkOutcome {
  readonly stars: RoundStars;
  readonly turns: number;
  readonly firstTry: number;
  /** Word ids seen on the path played (→ word chips). */
  readonly wordIds: readonly string[];
  /** "오늘 말해 본 표현", skipped lines included. */
  readonly practiceLines: readonly TalkLine[];
}

/** Outcome of a finished talk; null while it is still going (a quit talk earns nothing). */
export function talkOutcome(state: TalkState): TalkOutcome | null {
  if (state.phase !== 'done') return null;
  const turns = state.path.length;
  const firstTry = state.path.filter((p) => p.firstTry).length;
  const practiceLines = state.scene.practice.flatMap((_, i) => {
    const line = practiceLine(state, i);
    return line ? [line] : [];
  });
  return {
    stars: talkStars({
      turns,
      firstTry,
      practiceTotal: state.practiced.length,
      practiceDone: state.practiced.filter(Boolean).length,
    }),
    turns,
    firstTry,
    wordIds: pathWordIds(
      state.scene,
      state.path.map((p) => ({ turnId: p.turnId, choiceId: p.chosenId })),
    ),
    practiceLines,
  };
}

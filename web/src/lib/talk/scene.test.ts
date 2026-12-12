import { describe, expect, it } from 'vitest';
import type { TalkSceneBody } from '../../data/talkSchema';
import { STAR_THRESHOLDS } from '../game/stars';
import { createSeededRng } from '../random';
import { line, open, single, threeTurnScene } from './fixtures';
import {
  MAX_ATTEMPTS,
  TALK_RULES,
  allPaths,
  createTalkState,
  currentTurn,
  longestPathTurns,
  movingChoice,
  pathWordIds,
  practiceLine,
  shownChoices,
  talkOutcome,
  talkReducer,
  talkStars,
  type TalkAction,
  type TalkState,
} from './scene';

const run = (state: TalkState, ...actions: TalkAction[]) => actions.reduce(talkReducer, state);
const choose = (choiceId: string): TalkAction => ({ type: 'choose', choiceId });
const NEXT: TalkAction = { type: 'next' };
const fresh = (scene: TalkSceneBody = threeTurnScene(), seed = 1) => createTalkState(scene, createSeededRng(seed));

describe('TALK_RULES (ADR 0010 4절 table)', () => {
  it('pairs grades and keeps the table values', () => {
    expect(TALK_RULES[1]).toBe(TALK_RULES[2]);
    expect(TALK_RULES[3]).toBe(TALK_RULES[4]);
    expect(TALK_RULES[5]).toBe(TALK_RULES[6]);
    expect(TALK_RULES[1]).toEqual({
      pathTurns: { min: 3, max: 3 },
      choices: { min: 2, max: 2 },
      maxBranches: 0,
      minPathWords: 3,
      maxLineWords: 6,
      choiceEmoji: true,
    });
    expect(TALK_RULES[3]).toMatchObject({ pathTurns: { min: 2, max: 3 }, choices: { min: 2, max: 3 }, minPathWords: 4, maxLineWords: 10 });
    expect(TALK_RULES[5]).toMatchObject({ pathTurns: { min: 4, max: 6 }, choices: { min: 3, max: 3 }, maxBranches: 2, minPathWords: 5, maxLineWords: 14 });
    expect(MAX_ATTEMPTS).toBe(2);
  });
});

describe('turn graph', () => {
  it('lists the one path of a straight scene', () => {
    const result = allPaths(threeTurnScene());
    expect(result).toEqual({
      ok: true,
      paths: [
        [
          { turnId: 't1', choiceId: 't1-a' },
          { turnId: 't2', choiceId: 't2-a' },
          { turnId: 't3', choiceId: 't3-a' },
        ],
      ],
    });
    expect(longestPathTurns(threeTurnScene())).toBe(3);
  });

  it('follows open-turn branches and measures the longest path', () => {
    const scene: TalkSceneBody = {
      sceneId: 'g5-x',
      start: 'a',
      turns: [open('a', ['b', 'c']), single('b', 'c'), single('c', 'end')],
      practice: [{ id: 'p', turnId: 'c' }],
    };
    const result = allPaths(scene);
    expect(result.ok && result.paths.map((p) => p.map((s) => s.turnId))).toEqual([
      ['a', 'b', 'c'],
      ['a', 'c'],
    ]);
    expect(longestPathTurns(scene)).toBe(3);
  });

  it('reports a cycle and a missing turn', () => {
    const cycle: TalkSceneBody = { sceneId: 'g3-x', start: 'a', turns: [single('a', 'b'), single('b', 'a')], practice: [] };
    expect(allPaths(cycle)).toEqual({ ok: false, reason: 'cycle' });
    expect(longestPathTurns(cycle)).toBe(0);
    const missing: TalkSceneBody = { sceneId: 'g3-x', start: 'a', turns: [single('a', 'zz')], practice: [] };
    expect(allPaths(missing)).toEqual({ ok: false, reason: 'missing-turn' });
  });

  it('collects words from Mongle, every choice and only the reply that was shown', () => {
    const scene: TalkSceneBody = {
      sceneId: 'g3-x',
      start: 'a',
      turns: [
        {
          id: 'a',
          kind: 'open',
          mongle: line('What do you like?', { wordIds: ['like'] }),
          choices: [
            { id: 'c1', line: line('A cat.', { wordIds: ['cat'] }), reply: line('Cats are cute.', { wordIds: ['cute'] }), next: 'end' },
            { id: 'c2', line: line('A dog.', { wordIds: ['dog'] }), reply: line('Dogs run.', { wordIds: ['run'] }), next: 'end' },
          ],
        },
      ],
      practice: [],
    };
    expect(pathWordIds(scene, [{ turnId: 'a', choiceId: 'c1' }])).toEqual(['like', 'cat', 'dog', 'cute']);
    expect(pathWordIds(scene, [{ turnId: 'a', choiceId: 'c2' }])).toEqual(['like', 'cat', 'dog', 'run']);
  });
});

describe('talkReducer', () => {
  it('starts in intro and only "start" leaves it', () => {
    const s = fresh();
    expect(s.phase).toBe('intro');
    expect(currentTurn(s)).toBeNull();
    expect(run(s, choose('t1-a'), NEXT, { type: 'practiced' })).toBe(s);
    const started = run(s, { type: 'start' });
    expect(started.phase).toBe('turn');
    expect(currentTurn(started)?.id).toBe('t1');
    expect(talkReducer(started, { type: 'start' })).toBe(started);
  });

  it('shuffles every turn once with the injected rng (same seed, same order)', () => {
    const a = run(fresh(threeTurnScene(), 7), { type: 'start' });
    const b = run(fresh(threeTurnScene(), 7), { type: 'start' });
    expect(shownChoices(a).map((c) => c.id)).toEqual(shownChoices(b).map((c) => c.id));
    expect(new Set(shownChoices(a).map((c) => c.id))).toEqual(new Set(['t1-a', 't1-w1', 't1-w2']));
    const orders = new Set(Array.from({ length: 20 }, (_, seed) => shownChoices(run(fresh(threeTurnScene(), seed), { type: 'start' }))[0]?.id));
    expect(orders.size).toBeGreaterThan(1);
  });

  it('first-try answer: feedback correct, then the next turn', () => {
    const s = run(fresh(), { type: 'start' }, choose('t1-a'));
    expect(s).toMatchObject({ phase: 'feedback', lastFeedback: 'correct', path: [{ turnId: 't1', chosenId: 't1-a', firstTry: true }] });
    expect(movingChoice(s)?.id).toBe('t1-a');
    expect(talkReducer(s, choose('t1-w1'))).toBe(s); // locked during feedback
    const n = talkReducer(s, NEXT);
    expect(n).toMatchObject({ phase: 'turn', turnId: 't2', attempts: 0, wrongChoiceIds: [], lastFeedback: null });
    expect(talkReducer(n, NEXT)).toBe(n);
  });

  it('one wrong tap: retry, the tapped choice is out, then right = not first try', () => {
    const r = run(fresh(), { type: 'start' }, choose('t1-w1'));
    expect(r).toMatchObject({ phase: 'turn', attempts: 1, wrongChoiceIds: ['t1-w1'], lastFeedback: 'retry' });
    expect(talkReducer(r, choose('t1-w1'))).toBe(r); // same wrong again: ignored
    const c = talkReducer(r, choose('t1-a'));
    expect(c.lastFeedback).toBe('correct');
    expect(c.path).toEqual([{ turnId: 't1', chosenId: 't1-a', firstTry: false }]);
  });

  it(`${MAX_ATTEMPTS} wrong taps reveal the answer and move on along answer.next`, () => {
    const r = run(fresh(), { type: 'start' }, choose('t1-w1'), choose('t1-w2'));
    expect(r).toMatchObject({ phase: 'feedback', lastFeedback: 'reveal', attempts: 2, wrongChoiceIds: ['t1-w1', 't1-w2'] });
    expect(r.path).toEqual([{ turnId: 't1', chosenId: 't1-a', firstTry: false }]);
    expect(movingChoice(r)?.id).toBe('t1-a');
    expect(talkReducer(r, NEXT)).toMatchObject({ phase: 'turn', turnId: 't2' });
  });

  it('ignores unknown choices and choices of another turn', () => {
    const s = run(fresh(), { type: 'start' });
    expect(talkReducer(s, choose('nope'))).toBe(s);
    expect(talkReducer(s, choose('t2-a'))).toBe(s);
  });

  it('open turns: any choice is right on the first try and picks the branch', () => {
    const scene: TalkSceneBody = {
      sceneId: 'g5-x',
      start: 'a',
      turns: [open('a', ['b', 'end']), single('b', 'end')],
      practice: [{ id: 'p', turnId: 'a' }],
    };
    const s = run(fresh(scene), { type: 'start' }, choose('a-c2'));
    expect(s.path).toEqual([{ turnId: 'a', chosenId: 'a-c2', firstTry: true }]);
    expect(talkReducer(s, NEXT).phase).toBe('practice');
    expect(practiceLine(talkReducer(s, NEXT), 0)?.en).toBe('Pick a 2');
    const other = run(fresh(scene), { type: 'start' }, choose('a-c1'), NEXT);
    expect(other).toMatchObject({ phase: 'turn', turnId: 'b' });
  });

  it('after the last turn: practice lines one by one, then done', () => {
    let s = run(fresh(), { type: 'start' }, choose('t1-a'), NEXT, choose('t2-a'), NEXT, choose('t3-a'), NEXT);
    expect(s).toMatchObject({ phase: 'practice', practiceIndex: 0, practiced: [false, false, false] });
    expect(practiceLine(s, 0)?.en).toBe('Answer t1');
    expect(talkReducer(s, choose('t1-a'))).toBe(s);
    s = run(s, { type: 'practiced' });
    expect(s).toMatchObject({ phase: 'practice', practiceIndex: 1, practiced: [true, false, false] });
    s = run(s, { type: 'skip' }, { type: 'practiced' });
    expect(s).toMatchObject({ phase: 'done', practiced: [true, false, true] });
    expect(run(s, { type: 'practiced' }, { type: 'skip' }, NEXT)).toBe(s);
  });

  it('practice replays the revealed answer when the child never picked it', () => {
    const s = run(fresh(), { type: 'start' }, choose('t1-w1'), choose('t1-w2'), NEXT, choose('t2-a'), NEXT, choose('t3-a'), NEXT);
    expect(practiceLine(s, 0)?.en).toBe('Answer t1');
    expect(practiceLine(s, 9)).toBeNull();
  });
});

describe('talkStars (경계값)', () => {
  const stars = (turns: number, firstTry: number, practiceTotal: number, practiceDone: number) =>
    talkStars({ turns, firstTry, practiceTotal, practiceDone });

  it(`uses the shared ${STAR_THRESHOLDS.three}% threshold: 80% earns the accuracy star, 79% does not`, () => {
    expect(stars(5, 4, 3, 3)).toBe(3); // 80%
    expect(stars(100, 80, 3, 3)).toBe(3);
    expect(stars(100, 79, 3, 3)).toBe(2); // 79%
    expect(stars(3, 2, 3, 3)).toBe(2); // 66%
    expect(stars(3, 3, 3, 3)).toBe(3);
  });

  it('every practice line done earns the practice star; one skipped does not', () => {
    expect(stars(3, 3, 3, 2)).toBe(2);
    expect(stars(3, 3, 3, 0)).toBe(2);
    expect(stars(3, 0, 3, 3)).toBe(2);
    expect(stars(3, 0, 1, 1)).toBe(2);
  });

  it('every turn wrong and every line skipped still earns 1 star for finishing', () => {
    expect(stars(3, 0, 3, 0)).toBe(1);
    expect(stars(1, 0, 1, 0)).toBe(1);
  });

  it('rejects impossible counts', () => {
    expect(() => stars(3, 4, 3, 3)).toThrow(RangeError);
    expect(() => stars(-1, 0, 3, 3)).toThrow(RangeError);
    expect(() => stars(3, 1.5, 3, 3)).toThrow(RangeError);
    expect(() => stars(3, 3, 2, 3)).toThrow(RangeError);
    expect(() => stars(3, 3, -1, 0)).toThrow(RangeError);
  });
});

describe('talkOutcome', () => {
  it('is null until done (a quit talk earns nothing)', () => {
    const s = run(fresh(), { type: 'start' }, choose('t1-a'));
    expect(talkOutcome(s)).toBeNull();
  });

  it('all right + all practised = 3 stars, with path words and practice lines', () => {
    const scene: TalkSceneBody = {
      ...threeTurnScene(),
      turns: [single('t1', 't2', 2, ['dog']), single('t2', 't3', 2, ['cat']), single('t3', 'end', 2, ['dog', 'bird'])],
    };
    const s = run(
      fresh(scene),
      { type: 'start' },
      choose('t1-a'), NEXT, choose('t2-a'), NEXT, choose('t3-a'), NEXT,
      { type: 'practiced' }, { type: 'practiced' }, { type: 'practiced' },
    );
    expect(talkOutcome(s)).toEqual({
      stars: 3,
      turns: 3,
      firstTry: 3,
      wordIds: ['dog', 'cat', 'bird'],
      practiceLines: [line('Answer t1'), line('Answer t2'), line('Answer t3')],
    });
  });

  it('every turn revealed, every line skipped = 1 star', () => {
    const wrongTwice = (t: string): TalkAction[] => [choose(`${t}-w1`), choose(`${t}-w2`), NEXT];
    const s = run(
      fresh(),
      { type: 'start' },
      ...wrongTwice('t1'), ...wrongTwice('t2'), ...wrongTwice('t3'),
      { type: 'skip' }, { type: 'skip' }, { type: 'skip' },
    );
    expect(talkOutcome(s)).toMatchObject({ stars: 1, turns: 3, firstTry: 0 });
  });
});

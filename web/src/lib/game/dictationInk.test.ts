import { describe, expect, it } from 'vitest';
import type { DictationSentence } from '../../data/dictationSchema';
import {
  createInkDictationState,
  currentInkQuestion,
  inkDictationOutcome,
  inkDictationReducer,
  isSelfCheckedRound,
  resumeInkDictationState,
  selfCheckCounts,
  type InkDictationAction,
  type InkDictationState,
  type InkQuestion,
} from './dictationInk';

const q = (id: string): InkQuestion => ({
  sentence: { id, grade: 1, words: ['I', 'like', 'cats'], end: '.', ko: '뜻', emoji: '🐱', source: 'original', addedAt: '2026-12-06' } satisfies DictationSentence,
  review: false,
});
const run = (state: InkDictationState, actions: InkDictationAction[]) => actions.reduce(inkDictationReducer, state);
const start = (...ids: string[]) => run(createInkDictationState(ids.map(q)), [{ type: 'start' }]);
const choose = (choice: 'right' | 'again' | 'wrong'): InkDictationAction => ({ type: 'choose', choice });
const write: InkDictationAction = { type: 'finishWriting' };

describe('self-check reducer: dictation-game.md 6절 table (5 rows)', () => {
  it('1st try "맞았어요": firstTry, correct, wrongTaps 0; praise until next', () => {
    const s = run(start('s1-001'), [write, choose('right')]);
    expect(s.phase).toBe('praised');
    expect(s.lastCelebrate).toBe(true);
    expect(s.results).toEqual([{ sentenceId: 's1-001', wrongTaps: 0, correct: true, firstTry: true, selfChecked: true }]);
    expect(run(s, [{ type: 'next' }]).phase).toBe('done');
  });

  it('1st try "다시 쓸래요": no result, a 2nd writing with a fresh notebook (writeKey changes)', () => {
    const before = run(start('s1-001'), [write]);
    const s = run(before, [choose('again')]);
    expect(s.phase).toBe('writing');
    expect(s.attempt).toBe(2);
    expect(s.results).toEqual([]);
    expect(s.writeKey).toBe(before.writeKey + 1);
  });

  it('1st try "틀렸어요": not correct, wrongTaps 1, then copying', () => {
    const s = run(start('s1-001'), [write, choose('wrong')]);
    expect(s.phase).toBe('copy');
    expect(s.lastCelebrate).toBe(false);
    expect(s.results).toEqual([{ sentenceId: 's1-001', wrongTaps: 1, correct: false, firstTry: false, selfChecked: true }]);
  });

  it('2nd try "맞았어요": correct but not first try, wrongTaps 1', () => {
    const s = run(start('s1-001'), [write, choose('again'), write, choose('right')]);
    expect(s.results).toEqual([{ sentenceId: 's1-001', wrongTaps: 1, correct: true, firstTry: false, selfChecked: true }]);
  });

  it('2nd try "틀렸어요": not correct, wrongTaps 2, then copying', () => {
    const s = run(start('s1-001'), [write, choose('again'), write, choose('wrong')]);
    expect(s.phase).toBe('copy');
    expect(s.results).toEqual([{ sentenceId: 's1-001', wrongTaps: 2, correct: false, firstTry: false, selfChecked: true }]);
  });

  it('"다시 쓸래요" on the 2nd try does nothing', () => {
    const s = run(start('s1-001'), [write, choose('again'), write]);
    expect(run(s, [choose('again')])).toBe(s);
  });
});

describe('self-check reducer: flow and guards', () => {
  it('choices only on the comparison screen; finishing only while writing; next only after praise; copyDone only while copying', () => {
    const ready = createInkDictationState([q('s1-001')]);
    expect(run(ready, [write, choose('right'), { type: 'next' }, { type: 'copyDone' }])).toBe(ready);
    const writing = run(ready, [{ type: 'start' }]);
    expect(run(writing, [choose('right'), { type: 'next' }, { type: 'copyDone' }])).toBe(writing);
    const compare = run(writing, [write]);
    expect(run(compare, [write, { type: 'next' }, { type: 'copyDone' }])).toBe(compare);
    const praised = run(compare, [choose('right')]);
    expect(run(praised, [choose('wrong'), { type: 'copyDone' }])).toBe(praised); // no double answer
    const copying = run(compare, [choose('wrong')]);
    expect(run(copying, [choose('right'), { type: 'next' }])).toBe(copying);
    expect(run(writing, [{ type: 'start' }])).toBe(writing);
  });

  it('copying never changes the result; the next sentence starts at try 1 with a new notebook', () => {
    let s = run(start('s1-001', 's1-002'), [write, choose('again'), write, choose('wrong')]);
    const key = s.writeKey;
    s = run(s, [{ type: 'copyDone' }]);
    expect(s.phase).toBe('writing');
    expect(s.index).toBe(1);
    expect(s.attempt).toBe(1);
    expect(s.writeKey).toBe(key + 1);
    expect(s.results).toHaveLength(1);
    expect(currentInkQuestion(s)?.sentence.id).toBe('s1-002');
  });

  it('an empty round ends at start', () => {
    expect(run(createInkDictationState([]), [{ type: 'start' }]).phase).toBe('done');
    expect(currentInkQuestion(createInkDictationState([q('s1-001')]))).toBeNull();
  });
});

describe('outcome: stars, "다 맞았어요", review sentences (unchanged rules)', () => {
  const ids = ['s1-001', 's1-002', 's1-003', 's1-004', 's1-005'];
  const play = (plan: ('right' | 'againRight' | 'wrong')[]) => {
    let s = start(...ids);
    for (const p of plan) {
      if (p === 'right') s = run(s, [write, choose('right'), { type: 'next' }]);
      else if (p === 'againRight') s = run(s, [write, choose('again'), write, choose('right'), { type: 'next' }]);
      else s = run(s, [write, choose('wrong'), { type: 'copyDone' }]);
    }
    return s;
  };

  it('null until done; all first-try "맞았어요" = perfect, 3 stars', () => {
    expect(inkDictationOutcome(start(...ids))).toBeNull();
    const o = inkDictationOutcome(play(['right', 'right', 'right', 'right', 'right']));
    expect(o).toMatchObject({ total: 5, correct: 5, stars: 3, perfect: true, bestRun: 5, reviewSentenceIds: [] });
  });

  it('5-sentence boundaries: 4 / 3 / 2 first-try -> 3 / 2 / 1 stars; "다시 볼 문장" = not first try', () => {
    const four = inkDictationOutcome(play(['right', 'right', 'againRight', 'right', 'right']));
    expect(four).toMatchObject({ correct: 4, stars: 3, perfect: false });
    expect(four?.reviewSentenceIds).toEqual(['s1-003']);
    expect(inkDictationOutcome(play(['right', 'wrong', 'right', 'againRight', 'right']))?.stars).toBe(2);
    expect(inkDictationOutcome(play(['wrong', 'wrong', 'right', 'againRight', 'right']))?.stars).toBe(1);
  });
});

describe('self-check result helpers (result card, dictation-game.md 4-1절 7번)', () => {
  const r = (correct: boolean, firstTry: boolean, selfChecked = true) =>
    selfChecked ? { sentenceId: 's1-001', wrongTaps: 0, correct, firstTry, selfChecked: true as const } : { wordId: 'cat', wrongTaps: 0, correct, firstTry };

  it('counts first-try right, right after "다시 쓸래요", and "틀렸어요" (5행 표의 세 결과)', () => {
    expect(selfCheckCounts([r(true, true), r(true, true), r(true, false), r(false, false), r(false, false)])).toEqual({ right: 2, second: 1, wrong: 2 });
    expect(selfCheckCounts([])).toEqual({ right: 0, second: 0, wrong: 0 });
  });

  it('a round is self-checked only when every result is', () => {
    expect(isSelfCheckedRound([r(true, true), r(false, false)])).toBe(true);
    expect(isSelfCheckedRound([r(true, true), r(true, true, false)])).toBe(false);
    expect(isSelfCheckedRound([])).toBe(false);
  });
});

describe('resumeInkDictationState (keyboard → handwriting mid-round, ADR 0018 9절)', () => {
  const typed = { sentenceId: 'a', wrongTaps: 0, correct: true, firstTry: true };

  it('keeps the finished results; the current sentence is a fresh first writing with a new writeKey', () => {
    const s = resumeInkDictationState(['a', 'b'].map(q), 1, [typed], 7);
    expect(s).toMatchObject({ phase: 'writing', index: 1, attempt: 1, writeKey: 7, results: [typed] });
    const end = run(s, [write, choose('right'), { type: 'next' }]);
    expect(inkDictationOutcome(end)?.results).toHaveLength(2);
    // A mixed round is not "스스로 확인한 결과" only.
    expect(isSelfCheckedRound(end.results)).toBe(false);
  });

  it('an index past the end is done', () => {
    expect(resumeInkDictationState(['a'].map(q), 1, [typed], 1).phase).toBe('done');
  });
});

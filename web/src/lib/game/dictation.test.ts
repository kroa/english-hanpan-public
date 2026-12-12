import { describe, expect, it } from 'vitest';
import type { DictationSentence } from '../../data/dictationSchema';
import type { Grade } from '../grade';
import {
  DICTATION_CONFIG,
  MAX_ATTEMPTS,
  answerText,
  checkSentence,
  createDictationState,
  dictationHintsLeft,
  dictationOutcome,
  dictationReducer,
  normalizeAnswer,
  resumeDictationState,
  type DictationAction,
  type DictationQuestion,
  type DictationState,
} from './dictation';

const sentence = (grade: Grade, id: string, words: string[], end: '.' | '?' | '!' = '.', spell?: number): DictationSentence => ({
  id,
  grade,
  words,
  end,
  ko: '뜻',
  emoji: '🐶',
  ...(spell === undefined ? {} : { spell: { index: spell } }),
  source: 'original',
  addedAt: '2026-12-06',
});

const keyQuestion = (grade: Grade, id: string, words: string[], end: '.' | '?' | '!' = '.'): DictationQuestion => ({
  sentence: sentence(grade, id, words, end),
  review: false,
});

const C3 = DICTATION_CONFIG[3];
const C5 = DICTATION_CONFIG[5];
const C6 = DICTATION_CONFIG[6];

function run(state: DictationState, actions: DictationAction[], config = C3): DictationState {
  return actions.reduce((s, a) => dictationReducer(s, a, config), state);
}
const startKeys = (config: typeof C5, ...qs: DictationQuestion[]) => run(createDictationState(qs), [{ type: 'start' }], config);
const type = (text: string): DictationAction[] => Array.from(text).map((key) => ({ type: 'key', key }));

describe('DICTATION_CONFIG (dictation-game.md 2절, ADR 0018 7절)', () => {
  it('rounds, the keyboard alternative (grades 3~6), hints and strict checking follow the grade table', () => {
    const pick = (g: Grade) => {
      const c = DICTATION_CONFIG[g];
      return [c.questionCount, c.keyboard, c.hints, c.strict, c.showPicture, c.showMeaning, c.chunks];
    };
    expect(pick(1)).toEqual([5, false, 0, false, true, false, 'always']);
    expect(pick(2)).toEqual([5, false, 0, false, true, false, 'always']);
    expect(pick(3)).toEqual([6, true, 1, false, true, true, 'on_failure']);
    expect(pick(4)).toEqual([6, true, 1, false, true, true, 'on_failure']);
    expect(pick(5)).toEqual([6, true, 1, false, false, true, 'on_failure']);
    expect(pick(6)).toEqual([6, true, 1, true, false, true, 'on_failure']);
    expect(MAX_ATTEMPTS).toBe(2);
  });
});

describe('keyboard mode, grades 3~4 type like grade 5', () => {
  it('capitals and the end mark do not matter in grade 3', () => {
    const s = run(startKeys(C3, keyQuestion(3, 's3-001', ['The', 'dog', 'is', 'big'])), [...type('the dog is big'), { type: 'submit' }], C3);
    expect(s.lastFeedback).toBe('correct');
  });
});

describe('keyboard mode, grade 5 (D5, D13)', () => {
  const q = () => keyQuestion(5, 's5-001', ['She', 'goes', 'to', 'school']);

  it('letters fill the word being typed, a space moves on, extra spaces never pile up; capitals count as lowercase', () => {
    let s = run(startKeys(C5, q()), type('  SHE  goes to'), C5);
    expect(s.line).toEqual(['she', 'goes', 'to', '']);
    s = run(s, type(" school.!?,'"), C5); // grade 5 has no punctuation keys
    expect(s.line).toEqual(['she', 'goes', 'to', 'school']);
  });

  it('right spelling and order is right, capitals and the end mark do not matter', () => {
    const s = run(startKeys(C5, q()), [...type('she goes to school'), { type: 'submit' }], C5);
    expect(s.lastFeedback).toBe('correct');
    expect(s.results[0]).toEqual({ sentenceId: 's5-001', wrongTaps: 0, correct: true, firstTry: true });
  });

  it('"확인" with words left is not a try; the line nudges', () => {
    const s = run(startKeys(C5, q()), [...type('she goes to'), { type: 'submit' }], C5);
    expect(s.attempts).toBe(0);
    expect(s.nudge?.key).toBe(1);
    expect(s.phase).toBe('asking');
  });

  it('a wrong word: only it is marked and emptied, the others stay; typing goes back to it', () => {
    let s = run(startKeys(C5, q()), [...type('she gose to school'), { type: 'submit' }], C5);
    expect(s.attempts).toBe(1);
    expect(s.wrong).toEqual({ line: [1] });
    s = run(s, [{ type: 'clearWrong' }], C5);
    expect(s.line).toEqual(['she', '', 'to', 'school']);
    expect(s.cursor).toBe(1);
    s = run(s, [...type('goes'), { type: 'submit' }], C5);
    expect(s.lastFeedback).toBe('correct');
    expect(s.results[0]?.firstTry).toBe(false);
    expect(s.results[0]?.correct).toBe(true);
  });

  it('word order and one wrong letter are wrong; two wrong tries reveal the sentence', () => {
    let s = run(startKeys(C5, q()), [...type('goes she to school'), { type: 'submit' }], C5);
    expect(s.wrong?.line).toEqual([0, 1]);
    s = run(s, [{ type: 'clearWrong' }, ...type('she goes'), { type: 'erase' }, ...type('z'), { type: 'submit' }], C5);
    expect(s.lastFeedback).toBe('reveal');
    expect(s.line).toEqual(['she', 'goes', 'to', 'school']);
    expect(s.results[0]).toEqual({ sentenceId: 's5-001', wrongTaps: 2, correct: false, firstTry: false });
  });

  it('erase removes the last letter, going back over a space to the word before', () => {
    let s = run(startKeys(C5, q()), type('she g'), C5);
    s = run(s, [{ type: 'erase' }], C5);
    expect(s.line).toEqual(['she', '', '', '']);
    s = run(s, [{ type: 'erase' }], C5);
    expect(s.line).toEqual(['sh', '', '', '']);
    s = run(s, [{ type: 'erase' }, { type: 'erase' }, { type: 'erase' }], C5);
    expect(s.line).toEqual(['', '', '', '']);
  });

  it('the hint fills the first word that is not right, once per sentence; it cannot be erased and keeps the first try', () => {
    let s = run(startKeys(C5, q()), type('she gos'), C5);
    expect(dictationHintsLeft(s, C5)).toBe(1);
    s = run(s, [{ type: 'hint' }], C5);
    expect(s.line).toEqual(['she', 'goes', '', '']);
    expect(s.locked).toEqual([false, true, false, false]);
    expect(s.hint?.position).toBe(1);
    expect(s.cursor).toBe(2);
    expect(dictationHintsLeft(s, C5)).toBe(0);
    const again = run(s, [{ type: 'hint' }], C5);
    expect(again).toBe(s); // the second hint does nothing (D5)
    s = run(s, [{ type: 'erase' }], C5); // goes back over the locked word to "she"
    expect(s.line).toEqual(['sh', 'goes', '', '']);
    s = run(s, [...type('e'), { type: 'key', key: ' ' }, ...type('to school'), { type: 'submit' }], C5);
    expect(s.lastFeedback).toBe('correct');
    expect(s.results[0]?.firstTry).toBe(true);
  });

  it('a hint with every word already right is kept', () => {
    const s = run(startKeys(C5, q()), type('she goes to school'), C5);
    expect(run(s, [{ type: 'hint' }], C5)).toBe(s);
  });

  it('an unknown action key and keys after the last word do nothing', () => {
    const s = run(startKeys(C5, q()), type('she goes to school '), C5);
    expect(s.cursor).toBe(4);
    expect(run(s, type('x'), C5)).toBe(s);
    expect(run(s, [{ type: 'key', key: '1' }, { type: 'key', key: 'ab' }], C5)).toBe(s);
  });
});

describe('keyboard mode, grade 6: capitals and marks (D13)', () => {
  const q = () => keyQuestion(6, 's6-001', ['Yes,', 'I', 'can', 'swim']);

  it('capitals, the comma and the end mark are part of the answer', () => {
    const s = run(startKeys(C6, q()), [...type('Yes, I can swim.'), { type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('correct');
  });

  it('right spelling and order with only capitals/marks wrong: "almost" once (not a try), the second time it counts', () => {
    let s = run(startKeys(C6, q()), [...type('yes i can swim'), { type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('almost');
    expect(s.attempts).toBe(0);
    expect(s.almostShown).toBe(true);
    expect(s.phase).toBe('asking');
    s = run(s, [{ type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('wrong');
    expect(s.attempts).toBe(1);
    expect(s.wrong?.line).toEqual([0, 1, 3]);
    s = run(s, [{ type: 'clearWrong' }, ...type('Yes, I swim.'), { type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('correct');
    expect(s.results[0]).toMatchObject({ correct: true, firstTry: false });
  });

  it('a spelling mistake is wrong at once (no "almost")', () => {
    const s = run(startKeys(C6, q()), [...type('Yes, I can swin.'), { type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('wrong');
    expect(s.attempts).toBe(1);
  });

  it('the hint fills the word in its written form; the reveal shows the written sentence', () => {
    let s = run(startKeys(C6, q()), [{ type: 'hint' }], C6);
    expect(s.line).toEqual(['Yes,', '', '', '']);
    s = run(s, [...type('I can swin.'), { type: 'submit' }, { type: 'clearWrong' }, ...type('swum.'), { type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('reveal');
    expect(s.line).toEqual(['Yes,', 'I', 'can', 'swim.']);
  });

  it("a curly apostrophe key is a straight one", () => {
    const s = run(startKeys(C6, keyQuestion(6, 's6-002', ["I'm", 'very', 'happy', 'today', 'too'], '!')), [...type('I’m very happy today too!'), { type: 'submit' }], C6);
    expect(s.lastFeedback).toBe('correct');
  });
});

describe('checkSentence and normalizeAnswer (D13)', () => {
  const s = { words: ['She', "doesn't", 'like', 'milk'], end: '.' as const };

  it('grade 5: spaces, curly apostrophes, capitals and marks do not matter; spelling and order do', () => {
    expect(checkSentence('  she   DOESN’T like milk!! ', s, false)).toBe('right');
    expect(checkSentence("she doesn't like milk", s, false)).toBe('right');
    expect(checkSentence("she doesnt like milk", s, false)).toBe('wrong');
    expect(checkSentence("she doesn't like mill", s, false)).toBe('wrong');
    expect(checkSentence("doesn't she like milk", s, false)).toBe('wrong');
    expect(checkSentence('', s, false)).toBe('wrong');
  });

  it('grade 6: capitals and the end mark count; the rest is "almost"', () => {
    expect(checkSentence("She doesn't like milk.", s, true)).toBe('right');
    expect(checkSentence("She  doesn’t like milk .", s, true)).toBe('right');
    expect(checkSentence("she doesn't like milk.", s, true)).toBe('almost');
    expect(checkSentence("She doesn't like milk", s, true)).toBe('almost');
    expect(checkSentence("She doesn't like milk?", s, true)).toBe('almost');
    expect(checkSentence("She doesn't like mik.", s, true)).toBe('wrong');
  });

  it('the forms', () => {
    expect(answerText({ words: ['Yes,', 'I', 'do'], end: '!' })).toBe('Yes, I do!');
    expect(normalizeAnswer(' Yes ,  I DO ! ')).toBe('yes i do');
    expect(normalizeAnswer(' Yes ,  I DO ! ', true)).toBe('Yes, I DO!');
  });
});

describe('a whole round', () => {
  it('next goes on, the last one ends the round; the outcome uses starsForRound and lists "다시 볼 문장" (D12)', () => {
    const words = ['The', 'dog', 'is', 'big'];
    const qs = ['s3-001', 's3-002', 's3-003', 's3-004', 's3-005', 's3-006'].map((id) => keyQuestion(3, id, words));
    let s = startKeys(C3, ...qs);
    const right: DictationAction[] = [...type('the dog is big'), { type: 'submit' }];
    const wrongOnce: DictationAction[] = [...type('the dig is big'), { type: 'submit' }, { type: 'clearWrong' }, ...type('dog'), { type: 'submit' }];
    const plan = [right, wrongOnce, right, right, wrongOnce, right];
    for (const [i, actions] of plan.entries()) {
      expect(dictationOutcome(s)).toBeNull();
      s = run(s, [...actions, { type: 'next' }]);
      if (i < plan.length - 1) {
        expect(s.index).toBe(i + 1);
        expect(s.line).toEqual(['', '', '', '']);
        expect(s.attempts).toBe(0);
      }
    }
    expect(s.phase).toBe('done');
    const o = dictationOutcome(s);
    expect(o).toMatchObject({ total: 6, correct: 4, stars: 2, perfect: false, knownWordIds: [], reviewWordIds: [] });
    expect(o?.reviewSentenceIds).toEqual(['s3-002', 's3-005']);
  });

  it('an empty round ends at start; start twice does nothing; actions before start do nothing', () => {
    expect(run(createDictationState([]), [{ type: 'start' }]).phase).toBe('done');
    const ready = createDictationState([keyQuestion(3, 's3-001', ['I', 'can'])]);
    expect(run(ready, [...type('i'), { type: 'submit' }, { type: 'hint' }])).toBe(ready);
    const s = run(ready, [{ type: 'start' }]);
    expect(run(s, [{ type: 'start' }])).toBe(s);
    expect(run(s, [{ type: 'next' }, { type: 'clearWrong' }])).toBe(s);
  });
});

describe('resumeDictationState (handwriting → keyboard mid-round, ADR 0018 9절)', () => {
  const qs = [keyQuestion(3, 's3-001', ['I', 'like', 'cats']), keyQuestion(3, 's3-002', ['We', 'run'])];
  const done = { sentenceId: 's3-001', wrongTaps: 0, correct: true, firstTry: true, selfChecked: true as const };

  it('keeps the finished results and starts the current sentence fresh', () => {
    const s = resumeDictationState(qs, 1, [done]);
    expect(s.phase).toBe('asking');
    expect(s.index).toBe(1);
    expect(s.results).toEqual([done]);
    expect(s.line).toEqual(['', '']);
    expect(s.attempts).toBe(0);
    const right = run(s, [...type('we run'), { type: 'submit' }, { type: 'next' }]);
    expect(dictationOutcome(right)?.results).toEqual([done, { sentenceId: 's3-002', wrongTaps: 0, correct: true, firstTry: true }]);
  });

  it('an index past the end is done; a negative one is the first', () => {
    expect(resumeDictationState(qs, 5, []).phase).toBe('done');
    expect(resumeDictationState(qs, -1, []).index).toBe(0);
  });
});

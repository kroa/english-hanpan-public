import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CatalogJson, PackJson, Word } from '../../data/schema';
import { FREE_PACK_IDS } from '../access/packs';
import { GRADES, type Grade } from '../grade';
import { createSeededRng } from '../random';
import { decoyLetters, isPlainWord, letterWordOk, planBlanks, widenedRanges } from './letters';
import { roundOutcome } from './round';
import {
  GLOW_AT_WRONG,
  REVEAL_AT_WRONG,
  SPELLING_CONFIG,
  answerTile,
  createSpellingRound,
  createSpellingState,
  expectedLetter,
  hintsLeft,
  spellingEligible,
  spellingOutcome,
  spellingReducer,
  type SpellingAction,
  type SpellingConfig,
  type SpellingQuestion,
  type SpellingState,
} from './spelling';

/* ---------- fixtures ---------- */

const dataDir = new URL('../../data/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', dataDir), 'utf8')) as CatalogJson;
function loadPack(packId: string): Word[] {
  const meta = catalog.packs.find((p) => p.id === packId);
  if (!meta) throw new Error(packId);
  const json = JSON.parse(readFileSync(new URL(`packs/${packId}.json`, dataDir), 'utf8')) as PackJson;
  return json.words.map((w) => ({ ...w, packId, grade: meta.grade, topic: meta.topic }));
}
const allPacks = catalog.packs.map((p) => loadPack(p.id));
const FREE = Object.fromEntries(GRADES.map((g) => [g, loadPack(FREE_PACK_IDS[g][0] ?? '')])) as Record<Grade, Word[]>;
const othersOf = (grade: Grade, packId: string) => allPacks.flat().filter((w) => w.grade === grade && w.packId !== packId);

let n = 0;
function fake(word: string, extra: Partial<Word> = {}): Word {
  n += 1;
  return {
    id: `fake-${String(n)}`,
    word,
    meaningKo: `뜻${String(n)}`,
    pos: 'noun',
    difficulty: 1,
    emoji: String.fromCodePoint(0x1f300 + n),
    pictureOk: true,
    dictationOk: true,
    packId: 'p',
    grade: 3,
    topic: 't',
    ...extra,
  };
}

/** A hand-made question: "cat" with the first letter in place, tiles c-a-t-extra. */
function question(word: string, prefilled: number, extras: readonly string[] = []): SpellingQuestion {
  const letters = Array.from(word);
  const tiles = [...letters.slice(prefilled), ...extras].map((letter, i) => ({ id: `t${String(i)}`, letter }));
  return { answer: fake(word), letters, prefilled, tiles };
}
const CONFIG: SpellingConfig = { ...SPELLING_CONFIG[3], hints: 2 };
const run = (state: SpellingState, ...actions: SpellingAction[]) => actions.reduce((s, a) => spellingReducer(s, a, CONFIG), state);
const asking = (...qs: SpellingQuestion[]) => run(createSpellingState(qs), { type: 'start' });
const tileOf = (q: SpellingQuestion, letter: string, skip = 0) => q.tiles.filter((t) => t.letter === letter)[skip]?.id ?? '';

/* ---------- letters ---------- */

describe('isPlainWord / letterWordOk (S8)', () => {
  it.each(['cat', 'apple', 'a'])('%s is plain', (w) => {
    expect(isPlainWord(w)).toBe(true);
  });
  it.each(['ice cream', 'post office', 'T-shirt', "o'clock", 'I', 'Monday', 'mp3', 'cafe.', 'café', ''])('%j is not', (w) => {
    expect(isPlainWord(w)).toBe(false);
  });
  it('needs a picture and an emoji too', () => {
    expect(letterWordOk(fake('cat'))).toBe(true);
    expect(letterWordOk(fake('cat', { pictureOk: false }))).toBe(false);
    expect(letterWordOk(fake('cat', { emoji: '' }))).toBe(false);
    expect(spellingEligible([fake('cat'), fake('ice cream'), fake('I')]).map((w) => w.word)).toEqual(['cat']);
  });
});

describe('planBlanks (spelling-game.md 2절)', () => {
  it('1학년: 3 letters, at most 2 blanks, first letter in place', () => {
    expect(planBlanks(3, 2, true)).toEqual({ prefilled: 1, blanks: 2 });
  });
  it('2학년: 3~4 letters, first letter always in place', () => {
    expect(planBlanks(3, 3, true)).toEqual({ prefilled: 1, blanks: 2 });
    expect(planBlanks(4, 3, true)).toEqual({ prefilled: 1, blanks: 3 });
  });
  it('3학년: 5 letters, 4 blanks; 4학년 6 letters, 5 blanks, first letter may be a blank', () => {
    expect(planBlanks(5, 4, true)).toEqual({ prefilled: 1, blanks: 4 });
    expect(planBlanks(6, 5, false)).toEqual({ prefilled: 1, blanks: 5 });
    expect(planBlanks(4, 5, false)).toEqual({ prefilled: 0, blanks: 4 });
  });
  it('6학년: everything is blank, even 9 letters', () => {
    expect(planBlanks(9, 99, false)).toEqual({ prefilled: 0, blanks: 9 });
    expect(planBlanks(5, 99, false)).toEqual({ prefilled: 0, blanks: 5 });
  });
  it('a one letter word still has one blank', () => {
    expect(planBlanks(1, 2, true)).toEqual({ prefilled: 0, blanks: 1 });
  });
});

describe('decoyLetters (S9)', () => {
  it('never uses a letter of the word, no letter twice, confusable letters first', () => {
    for (let seed = 1; seed <= 30; seed += 1) {
      const d = decoyLetters('bad', 3, createSeededRng(seed));
      expect(d).toHaveLength(3);
      expect(new Set(d).size).toBe(3);
      for (const ch of d) expect('bad').not.toContain(ch);
    }
    // "b" is confusable with d/p/q: d is in the word, so p and q come before random letters
    expect(new Set(decoyLetters('bd', 2, createSeededRng(7)))).toEqual(new Set(['p', 'q']));
  });
  it('0 extras is an empty list, and the same seed gives the same extras', () => {
    expect(decoyLetters('cat', 0, createSeededRng(1))).toEqual([]);
    expect(decoyLetters('cat', 3, createSeededRng(5))).toEqual(decoyLetters('cat', 3, createSeededRng(5)));
  });
});

describe('widenedRanges', () => {
  it('goes +1 above, then -1 below, then +2 above; never below 2 letters', () => {
    expect(widenedRanges({ min: 5, max: 7 })).toEqual([
      { min: 5, max: 7 },
      { min: 5, max: 8 },
      { min: 4, max: 8 },
      { min: 4, max: 9 },
    ]);
    expect(widenedRanges({ min: 2, max: 2 })[2]).toEqual({ min: 2, max: 3 });
  });
});

/* ---------- config ---------- */

describe('SPELLING_CONFIG (grade table)', () => {
  it('questions 5/6/8/8/10/10', () => {
    expect(GRADES.map((g) => SPELLING_CONFIG[g].questionCount)).toEqual([5, 6, 8, 8, 10, 10]);
  });
  it('letters 3 / 3-4 / 4-5 / 4-6 / 5-7 / 5-9', () => {
    expect(GRADES.map((g) => [SPELLING_CONFIG[g].minLength, SPELLING_CONFIG[g].maxLength])).toEqual([[3, 3], [3, 4], [4, 5], [4, 6], [5, 7], [5, 9]]);
  });
  it('blanks 2/3/4/5/6/all, extra tiles 0/0/1/2/2/3, hints inf/inf/3/3/2/1', () => {
    expect(GRADES.map((g) => SPELLING_CONFIG[g].maxBlanks)).toEqual([2, 3, 4, 5, 6, 99]);
    expect(GRADES.map((g) => SPELLING_CONFIG[g].extraTiles)).toEqual([0, 0, 1, 2, 2, 3]);
    expect(GRADES.map((g) => SPELLING_CONFIG[g].hints)).toEqual([Infinity, Infinity, 3, 3, 2, 1]);
  });
  it('the Korean meaning shows from 3학년', () => {
    expect(GRADES.map((g) => SPELLING_CONFIG[g].showMeaning)).toEqual([false, false, true, true, true, true]);
  });
});

/* ---------- round creation ---------- */

describe('createSpellingRound', () => {
  // Content check (spelling-game.md 3절: free pack candidates >= questions + 4): measured with the real candidate filter,
  // the free pack alone. After the word additions (T113) the counts are 10 / 10 / 12 / 12 / 14 / 16.
  const inRangeCount = (grade: Grade) => {
    const c = SPELLING_CONFIG[grade];
    return spellingEligible(FREE[grade]).filter((w) => w.word.length >= c.minLength && w.word.length <= c.maxLength).length;
  };
  it('each grade\'s free pack has questions + 4 or more candidates in the grade\'s own length range', () => {
    expect(GRADES.map(inRangeCount)).toEqual([10, 10, 12, 12, 14, 16]);
    for (const g of GRADES) expect(inRangeCount(g)).toBeGreaterThanOrEqual(SPELLING_CONFIG[g].questionCount + 4);
  });

  it.each(GRADES)('grade %i: a round is built from the free pack alone, never widening the range', (grade) => {
    const c = SPELLING_CONFIG[grade];
    const pack = FREE[grade];
    for (let seed = 1; seed <= 20; seed += 1) {
      const r = createSpellingRound({ packWords: pack, config: c, rng: createSeededRng(seed) });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      for (const q of r.questions) {
        expect(q.answer.word.length).toBeGreaterThanOrEqual(c.minLength);
        expect(q.answer.word.length).toBeLessThanOrEqual(c.maxLength);
        expect(q.answer.packId).toBe(pack[0]?.packId);
      }
    }
  });

  it.each(GRADES)('grade %i: with the grade\'s other packs a round can always be built too', (grade) => {
    const pack = FREE[grade];
    for (let seed = 1; seed <= 20; seed += 1) {
      const r = createSpellingRound({ packWords: pack, otherWords: othersOf(grade, pack[0]?.packId ?? ''), config: SPELLING_CONFIG[grade], rng: createSeededRng(seed) });
      expect(r.ok).toBe(true);
    }
  });

  it.each(GRADES)('grade %i: right number of questions, in range, all distinct, blanks and tiles as the table says (S1~S3)', (grade) => {
    const c = SPELLING_CONFIG[grade];
    const pack = FREE[grade];
    for (let seed = 1; seed <= 12; seed += 1) {
      const r = createSpellingRound({ packWords: pack, otherWords: othersOf(grade, pack[0]?.packId ?? ''), config: c, rng: createSeededRng(seed) });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      expect(r.questions).toHaveLength(c.questionCount);
      expect(new Set(r.questions.map((q) => q.answer.id)).size).toBe(c.questionCount);
      expect(new Set(r.questions.map((q) => q.answer.emoji)).size).toBe(c.questionCount);
      for (const q of r.questions) {
        expect(isPlainWord(q.answer.word)).toBe(true);
        const len = q.answer.word.length;
        // the widest range a round may use (one longer, one shorter, two longer)
        expect(len).toBeGreaterThanOrEqual(Math.max(2, c.minLength - 1));
        expect(len).toBeLessThanOrEqual(c.maxLength + 2);
        const blanks = len - q.prefilled;
        expect(blanks).toBeLessThanOrEqual(c.maxBlanks);
        if (c.fixFirst) expect(q.prefilled).toBeGreaterThanOrEqual(1);
        expect(q.tiles).toHaveLength(blanks + c.extraTiles);
        // the tiles hold the blank letters plus extras that are not in the word
        const rest = [...q.letters.slice(q.prefilled)].sort();
        const have = q.tiles.map((t) => t.letter);
        const extras = [...have];
        for (const ch of rest) extras.splice(extras.indexOf(ch), 1);
        for (const ch of extras) expect(q.answer.word).not.toContain(ch);
      }
    }
  });

  it('grade 6 words are all blank and have letters + 3 tiles; grade 1 words have 3 letters, 2 blanks, 2 tiles', () => {
    const six = createSpellingRound({ packWords: FREE[6], otherWords: othersOf(6, FREE[6][0]?.packId ?? ''), config: SPELLING_CONFIG[6], rng: createSeededRng(3) });
    const one = createSpellingRound({ packWords: FREE[1], otherWords: othersOf(1, FREE[1][0]?.packId ?? ''), config: SPELLING_CONFIG[1], rng: createSeededRng(3) });
    if (!six.ok || !one.ok) throw new Error('round');
    for (const q of six.questions) {
      expect(q.prefilled).toBe(0);
      expect(q.tiles).toHaveLength(q.letters.length + 3);
    }
    for (const q of one.questions) {
      expect([q.letters.length, q.prefilled, q.tiles.length]).toEqual([3, 1, 2]);
    }
  });

  it('the same seed makes the same round; another seed another round (S9)', () => {
    const make = (seed: number) => {
      const r = createSpellingRound({ packWords: FREE[4], otherWords: othersOf(4, FREE[4][0]?.packId ?? ''), config: SPELLING_CONFIG[4], rng: createSeededRng(seed) });
      return r.ok ? r.questions.map((q) => [q.answer.id, q.tiles.map((t) => t.letter).join('')]) : null;
    };
    expect(make(9)).toEqual(make(9));
    expect(make(9)).not.toEqual(make(10));
  });

  it('skips words with a space, hyphen, capital or no picture, and the same picture twice', () => {
    const cfg: SpellingConfig = { ...SPELLING_CONFIG[3], questionCount: 2 };
    const pool = [
      fake('ice cream', { grade: 3 }),
      fake('T-shirt', { grade: 3 }),
      fake('Mom', { grade: 3 }),
      fake('lamp', { grade: 3, pictureOk: false }),
      fake('moon', { grade: 3, emoji: '🌙' }),
      fake('luna', { grade: 3, emoji: '🌙' }),
      fake('desk', { grade: 3 }),
    ];
    const r = createSpellingRound({ packWords: pool, config: cfg, rng: createSeededRng(2) });
    expect(r.ok).toBe(true);
    if (r.ok) {
      const words = r.questions.map((q) => q.answer.word);
      expect(words).toHaveLength(2);
      expect(words).toContain('desk');
      expect(words.filter((w) => w === 'moon' || w === 'luna')).toHaveLength(1);
    }
  });

  it('widens the range one step at a time when the grade has too few words (3절)', () => {
    const cfg: SpellingConfig = { ...SPELLING_CONFIG[1], questionCount: 3 }; // 3 letters only
    const pool = [fake('cat'), fake('dog'), fake('bird'), fake('fish')];
    const r = createSpellingRound({ packWords: pool, config: cfg, rng: createSeededRng(1) });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.questions.map((q) => q.answer.word.length).sort()).toEqual([3, 3, 4]);
  });

  it('words inside the grade range always come before widened ones', () => {
    const cfg: SpellingConfig = { ...SPELLING_CONFIG[1], questionCount: 3 };
    const pool = [fake('cat'), fake('dog'), fake('pig'), fake('bird'), fake('fish'), fake('frog')];
    for (let seed = 1; seed <= 10; seed += 1) {
      const r = createSpellingRound({ packWords: pool, config: cfg, rng: createSeededRng(seed) });
      expect(r.ok && r.questions.every((q) => q.answer.word.length === 3)).toBe(true);
    }
  });

  it('too few words even after widening: not_enough_words (no error screen, the caller goes home)', () => {
    const r = createSpellingRound({ packWords: [fake('cat'), fake('dog')], config: SPELLING_CONFIG[1], rng: createSeededRng(1) });
    expect(r).toEqual({ ok: false, reason: 'not_enough_words' });
  });

  it('only the pack grade tops a short pack up', () => {
    const cfg: SpellingConfig = { ...SPELLING_CONFIG[1], questionCount: 3 };
    const r = createSpellingRound({
      packWords: [fake('cat', { grade: 1 }), fake('dog', { grade: 1 })],
      otherWords: [fake('pig', { grade: 2 }), fake('cow', { grade: 1 })],
      config: cfg,
      rng: createSeededRng(1),
    });
    expect(r.ok && r.questions.map((q) => q.answer.word).sort()).toEqual(['cat', 'cow', 'dog']);
  });
});

/* ---------- reducer ---------- */

describe('spellingReducer: placing tiles (S4, S5)', () => {
  const q = question('cat', 1, ['d']); // "c" is in place; blanks a, t; extra d
  it('a right tile goes to the leftmost blank; the last one finishes the question as first try', () => {
    let s = asking(q);
    s = run(s, { type: 'tile', tileId: tileOf(q, 'a') });
    expect(s.slots).toEqual([tileOf(q, 'a'), null]);
    expect(s.phase).toBe('asking');
    s = run(s, { type: 'tile', tileId: tileOf(q, 't') });
    expect(s.phase).toBe('feedback');
    expect(s.lastFeedback).toBe('correct');
    expect(s.results).toEqual([{ wordId: q.answer.id, wrongTaps: 0, correct: true, firstTry: true }]);
  });
  it('a wrong tile is only counted: nothing is placed, nothing is cleared', () => {
    let s = asking(q);
    s = run(s, { type: 'tile', tileId: tileOf(q, 'a') }, { type: 'tile', tileId: tileOf(q, 'd') });
    expect(s.slots).toEqual([tileOf(q, 'a'), null]);
    expect(s.wrongTaps).toBe(1);
    expect(s.lastFeedback).toBe('wrong');
    expect(s.lastWrong?.tileId).toBe(tileOf(q, 'd'));
  });
  it('a miss on the way makes the question not first try but still correct', () => {
    let s = asking(q);
    s = run(s, { type: 'tile', tileId: tileOf(q, 't') }, { type: 'tile', tileId: tileOf(q, 'a') }, { type: 'tile', tileId: tileOf(q, 't') });
    expect(s.results[0]).toEqual({ wordId: q.answer.id, wrongTaps: 1, correct: true, firstTry: false });
  });
  it('ignores taps before start, on a placed tile, an unknown tile, and after the question ended', () => {
    const idle = createSpellingState([q]);
    expect(spellingReducer(idle, { type: 'tile', tileId: 't0' }, CONFIG)).toBe(idle);
    let s = asking(q);
    s = run(s, { type: 'tile', tileId: tileOf(q, 'a') });
    expect(run(s, { type: 'tile', tileId: tileOf(q, 'a') })).toBe(s);
    expect(run(s, { type: 'tile', tileId: 'nope' })).toBe(s);
    const done = run(s, { type: 'tile', tileId: tileOf(q, 't') });
    expect(run(done, { type: 'tile', tileId: tileOf(q, 'd') })).toBe(done);
  });
  it('repeated letters: either "p" tile fills a "p" blank', () => {
    const apple = question('apple', 1);
    let s = asking(apple);
    for (const letter of ['p', 'p', 'l', 'e']) s = run(s, { type: 'tile', tileId: apple.tiles.find((t) => t.letter === letter && !s.slots.includes(t.id))?.id ?? '' });
    expect(s.lastFeedback).toBe('correct');
  });
});

describe('spellingReducer: wrong taps 3 and 4, tap spam (S6)', () => {
  const q = question('cat', 1, ['d', 'b', 'p', 'q']);
  const wrong = (s: SpellingState, letter: string) => run(s, { type: 'tile', tileId: tileOf(q, letter) });

  it(`the ${String(GLOW_AT_WRONG)}rd wrong tap lights the right tile without using a hint; the ${String(REVEAL_AT_WRONG)}th shows the answer`, () => {
    let s = asking(q);
    s = wrong(wrong(s, 'd'), 'b');
    expect(s.glow).toBeNull();
    s = wrong(s, 'p');
    expect(s.wrongTaps).toBe(3);
    expect(s.glow?.tileId).toBe(tileOf(q, 'a'));
    expect(s.hintsUsed).toBe(0);
    s = wrong(s, 'q');
    expect(s.phase).toBe('feedback');
    expect(s.lastFeedback).toBe('reveal');
    expect(s.slots.every((x) => x !== null)).toBe(true);
    expect(s.results[0]).toEqual({ wordId: q.answer.id, wrongTaps: 4, correct: false, firstTry: false });
    // the answer filled the blanks with the right letters, left to right
    const filled = s.slots.map((id) => q.tiles.find((t) => t.id === id)?.letter);
    expect(filled).toEqual(['a', 't']);
  });
  it('the same wrong tile tapped again for the same blank counts once', () => {
    let s = asking(q);
    s = wrong(wrong(wrong(wrong(s, 'd'), 'd'), 'd'), 'd');
    expect(s.wrongTaps).toBe(1);
  });
  it('a right tile resets which wrong tiles were counted, so the same tile counts again on the next blank', () => {
    let s = asking(q);
    s = wrong(s, 'd');
    s = run(s, { type: 'tile', tileId: tileOf(q, 'a') });
    s = wrong(s, 'd');
    expect(s.wrongTaps).toBe(2);
  });
  it('a miss after the 3rd keeps counting to the 4th even on the last blank', () => {
    let s = asking(q);
    s = run(s, { type: 'tile', tileId: tileOf(q, 'a') });
    s = wrong(wrong(wrong(wrong(s, 'd'), 'b'), 'p'), 'q');
    expect(s.lastFeedback).toBe('reveal');
  });
});

describe('spellingReducer: hints (S7)', () => {
  const q = question('cat', 1, ['d']);
  it('a hint lights the tile for the next blank and counts; hints do not break first try', () => {
    let s = asking(q);
    s = run(s, { type: 'hint' });
    expect(s.glow?.tileId).toBe(tileOf(q, 'a'));
    expect(s.hintsUsed).toBe(1);
    s = run(s, { type: 'tile', tileId: tileOf(q, 'a') }, { type: 'tile', tileId: tileOf(q, 't') });
    expect(s.results[0]?.firstTry).toBe(true);
  });
  it('limited hints: the last one lights, the next is ignored; the count restarts on every question', () => {
    const limited: SpellingConfig = { ...CONFIG, hints: 1 };
    let s = run(createSpellingState([q, question('dog', 1)]), { type: 'start' });
    s = spellingReducer(s, { type: 'hint' }, limited);
    const again = spellingReducer(s, { type: 'hint' }, limited);
    expect(again).toBe(s);
    expect(hintsLeft(s, limited)).toBe(0);
    s = spellingReducer(spellingReducer(spellingReducer(s, { type: 'tile', tileId: tileOf(q, 'a') }, limited), { type: 'tile', tileId: tileOf(q, 't') }, limited), { type: 'next' }, limited);
    expect(s.hintsUsed).toBe(0);
    expect(hintsLeft(s, limited)).toBe(1);
  });
  it('unlimited hints (1~2학년) never run out', () => {
    const unlimited: SpellingConfig = { ...CONFIG, hints: Infinity };
    let s = asking(q);
    for (let i = 0; i < 6; i += 1) s = spellingReducer(s, { type: 'hint' }, unlimited);
    expect(s.hintsUsed).toBe(6);
    expect(hintsLeft(s, unlimited)).toBe(Infinity);
  });
  it('the hint points at the right tile after some blanks are filled', () => {
    const s = run(asking(q), { type: 'tile', tileId: tileOf(q, 'a') });
    expect(expectedLetter(q, s.slots)).toBe('t');
    expect(answerTile(q, s.slots)?.letter).toBe('t');
  });
});

describe('spellingReducer: round flow and outcome', () => {
  const qs = [question('cat', 1), question('dog', 1), question('pig', 1), question('cow', 1), question('hen', 1)];
  const solve = (s: SpellingState, q: SpellingQuestion) => {
    let t = s;
    for (const letter of q.letters.slice(q.prefilled)) t = run(t, { type: 'tile', tileId: q.tiles.find((x) => x.letter === letter && !t.slots.includes(x.id))?.id ?? '' });
    return t;
  };
  it('start, next, done; the outcome is null until the round is done (a quit round earns nothing)', () => {
    let s = asking(...qs);
    expect(spellingOutcome(s)).toBeNull();
    for (const q of qs) {
      s = run(solve(s, q), { type: 'next' });
    }
    expect(s.phase).toBe('done');
    const o = spellingOutcome(s);
    expect(o).toMatchObject({ total: 5, correct: 5, stars: 3, perfect: true, bestRun: 5 });
    expect(o).toEqual(roundOutcome(s.results));
  });
  it('a revealed word is not first try and goes to "다시 볼 단어"; stars follow the shared rule', () => {
    const withExtras = question('cat', 1, ['d', 'b', 'p', 'q']);
    let s = asking(withExtras, ...qs.slice(1));
    for (const letter of ['d', 'b', 'p', 'q']) s = run(s, { type: 'tile', tileId: tileOf(withExtras, letter) });
    s = run(s, { type: 'next' });
    for (const q of qs.slice(1)) s = run(solve(s, q), { type: 'next' });
    const o = spellingOutcome(s);
    expect(o?.reviewWordIds).toEqual([withExtras.answer.id]);
    expect(o).toMatchObject({ total: 5, correct: 4, stars: 3, perfect: false, bestRun: 4 });
  });
  it('start only works once; next only after a question ended', () => {
    const s = asking(...qs);
    expect(run(s, { type: 'start' })).toBe(s);
    expect(run(s, { type: 'next' })).toBe(s);
    const empty = run(createSpellingState([]), { type: 'start' });
    expect(empty.phase).toBe('done');
  });
});

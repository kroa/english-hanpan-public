import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CatalogJson, PackJson, Word } from '../../data/schema';
import { GRADES, type Grade } from '../grade';
import { createSeededRng } from '../random';
import {
  LISTEN_CONFIG,
  createListenRound,
  createListenState,
  currentQuestion,
  listenEligible,
  listenOutcome,
  listenReducer,
  similarSlotCount,
  similarity,
  splitSimilarSlots,
  wordsClash,
  type ListenAction,
  type ListenConfig,
  type ListenQuestion,
  type ListenState,
} from './listen';

/* ---------- fixtures ---------- */

const dataDir = new URL('../../data/', import.meta.url);
const catalog = JSON.parse(readFileSync(new URL('catalog.json', dataDir), 'utf8')) as CatalogJson;
function loadPack(packId: string): Word[] {
  const meta = catalog.packs.find((p) => p.id === packId);
  if (!meta) throw new Error(packId);
  const json = JSON.parse(readFileSync(new URL(`packs/${packId}.json`, dataDir), 'utf8')) as PackJson;
  return json.words.map((w) => ({ ...w, packId, grade: meta.grade, topic: meta.topic }));
}
const PACK_OF_GRADE: Record<Grade, string> = {
  1: 'g1-animals',
  2: 'g2-food',
  3: 'g3-school',
  4: 'g4-town',
  5: 'g5-transport',
  6: 'g6-nature',
};
const REAL = Object.fromEntries(GRADES.map((g) => [g, loadPack(PACK_OF_GRADE[g])])) as Record<Grade, Word[]>;

const EMOJIS = ['🐶', '🐱', '🐦', '🐟', '🐰', '🐻', '🐷', '🐮', '🦆', '🐵', '🐘', '🦁', '🍎', '🍌', '🍇', '🍓'];
let emojiIndex = 0;
function word(id: string, extra: Partial<Word> = {}): Word {
  const emoji = EMOJIS[emojiIndex++ % EMOJIS.length] ?? '🐶';
  return {
    id,
    word: id,
    meaningKo: `뜻-${id}`,
    pos: 'noun',
    difficulty: 1,
    emoji,
    pictureOk: true,
    dictationOk: true,
    packId: 'g3-test',
    grade: 3,
    topic: 'test',
    ...extra,
  };
}
const ids = (words: readonly Word[]) => words.map((w) => w.id);

function round(grade: Grade, seed: number): readonly ListenQuestion[] {
  const result = createListenRound({ packWords: REAL[grade], config: LISTEN_CONFIG[grade], rng: createSeededRng(seed) });
  if (!result.ok) throw new Error(`round failed for ${grade}`);
  return result.questions;
}

function assertRoundRules(questions: readonly ListenQuestion[], config: ListenConfig) {
  expect(questions).toHaveLength(config.questionCount);
  // no answer twice in one round
  expect(new Set(questions.map((q) => q.answer.id)).size).toBe(config.questionCount);
  for (const q of questions) {
    expect(q.choices).toHaveLength(config.choiceCount);
    expect(ids(q.choices)).toContain(q.answer.id);
    expect(new Set(ids(q.choices)).size).toBe(config.choiceCount);
    expect(new Set(q.choices.map((c) => c.emoji)).size).toBe(config.choiceCount);
    expect(new Set(q.choices.map((c) => c.meaningKo)).size).toBe(config.choiceCount);
    expect(new Set(q.choices.map((c) => c.word.toLowerCase())).size).toBe(config.choiceCount);
  }
}

/* ---------- config ---------- */

describe('LISTEN_CONFIG (grade-levels.md 2절)', () => {
  it.each([
    [1, 6, 3, 0, 'easy'],
    [2, 8, 4, 20, 'random'],
    [3, 10, 4, 40, 'random'],
    [4, 10, 4, 60, 'random'],
    [5, 12, 4, 70, 'random'],
    [6, 12, 5, 80, 'random'],
  ] as const)('grade %i: %i questions, %i choices, %i%% confusing, 2 tries', (grade, questionCount, choiceCount, similarPercent, rest) => {
    expect(LISTEN_CONFIG[grade]).toEqual({ questionCount, choiceCount, maxAttempts: 2, similarPercent, rest });
  });
});

describe('similarSlotCount (판 단위 올림, ADR 0012 4절)', () => {
  it.each([
    [1, 0],
    [2, 5], // 8 x 3 x 20% = 4.8
    [3, 12], // 10 x 3 x 40% = 12 exactly (no float drift up to 13)
    [4, 18], // 10 x 3 x 60% = 18 exactly
    [5, 26], // 12 x 3 x 70% = 25.2
    [6, 39], // 12 x 4 x 80% = 38.4
  ] as const)('grade %i -> %i slots', (grade, slots) => {
    expect(similarSlotCount(LISTEN_CONFIG[grade])).toBe(slots);
  });

  it('grade 3 and grade 4 differ, and the share rises with the grade', () => {
    const shares = GRADES.map((g) => similarSlotCount(LISTEN_CONFIG[g]) / (LISTEN_CONFIG[g].questionCount * (LISTEN_CONFIG[g].choiceCount - 1)));
    expect(similarSlotCount(LISTEN_CONFIG[3])).not.toBe(similarSlotCount(LISTEN_CONFIG[4]));
    for (let i = 1; i < shares.length; i += 1) expect(shares[i]).toBeGreaterThan(shares[i - 1] ?? 0);
  });

  it('rounds up at the boundary: just above an integer goes up, exact stays', () => {
    const base = { questionCount: 10, choiceCount: 4, maxAttempts: 2, rest: 'random' } as const;
    expect(similarSlotCount({ ...base, similarPercent: 0 })).toBe(0);
    expect(similarSlotCount({ ...base, similarPercent: 1 })).toBe(1); // 0.3
    expect(similarSlotCount({ ...base, similarPercent: 100 })).toBe(30);
    expect(similarSlotCount({ ...base, similarPercent: 40 })).toBe(12);
    expect(similarSlotCount({ ...base, similarPercent: 41 })).toBe(13); // 12.3
  });
});

describe('splitSimilarSlots', () => {
  it('sums to the total and differs by at most 1 between questions, 0..max', () => {
    for (let total = 0; total <= 30; total += 1) {
      const parts = splitSimilarSlots(total, 10, createSeededRng(total + 1));
      expect(parts.reduce((a, b) => a + b, 0)).toBe(total);
      expect(Math.max(...parts) - Math.min(...parts)).toBeLessThanOrEqual(1);
    }
  });
});

describe('listenEligible', () => {
  it('keeps only pictureOk words with an emoji', () => {
    const a = word('a');
    const noPicture = word('b', { pictureOk: false });
    const noEmoji = Object.fromEntries(Object.entries(word('c')).filter(([k]) => k !== 'emoji')) as Word;
    expect(ids(listenEligible([a, noPicture, noEmoji]))).toEqual(['a']);
  });
});

/* ---------- question generation ---------- */

describe('createListenRound with the real packs', () => {
  it.each(GRADES)('grade %i: follows every round rule over 200 seeds (C1, C2, C7)', (grade) => {
    for (let seed = 1; seed <= 200; seed++) {
      assertRoundRules(round(grade, seed), LISTEN_CONFIG[grade]);
    }
  });

  it('only uses words of the chosen pack when the pack is big enough', () => {
    for (const q of round(3, 3)) {
      for (const c of q.choices) expect(c.packId).toBe(PACK_OF_GRADE[3]);
    }
  });

  it('same seed -> same round; another seed -> another round', () => {
    expect(round(3, 99)).toEqual(round(3, 99));
    const a = round(3, 1).map((q) => [q.answer.id, ...ids(q.choices)].join());
    const b = round(3, 2).map((q) => [q.answer.id, ...ids(q.choices)].join());
    expect(a).not.toEqual(b);
  });

  it('places the answer evenly over every position', () => {
    const counts = [0, 0, 0, 0];
    let total = 0;
    for (let seed = 1; seed <= 300; seed++) {
      for (const q of round(3, seed)) {
        const i = ids(q.choices).indexOf(q.answer.id);
        counts[i] = (counts[i] ?? 0) + 1;
        total += 1;
      }
    }
    for (const c of counts) {
      expect(c).toBeGreaterThan(total / 4 - total * 0.05);
      expect(c).toBeLessThan(total / 4 + total * 0.05);
    }
  });

  it('uses each pack word as an answer across seeds (no word starves)', () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 50; seed++) for (const q of round(5, seed)) seen.add(q.answer.id);
    expect(seen.size).toBe(listenEligible(REAL[5]).length);
  });
});

describe('createListenRound over the new packs (한 판은 팩의 단어 중 무작위, 중복 없음)', () => {
  const packs: [string, Grade][] = [['g1-colors', 1], ['g3-school', 3], ['g6-nature', 6]];
  it.each(packs)('%s: no repeated answers and different seeds pick different word sets', (packId, grade) => {
    const words = loadPack(packId);
    const sets = new Set<string>();
    for (let seed = 1; seed <= 30; seed += 1) {
      const result = createListenRound({ packWords: words, config: LISTEN_CONFIG[grade], rng: createSeededRng(seed) });
      if (!result.ok) throw new Error('round failed');
      const ids = result.questions.map((q) => q.answer.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.every((id) => words.some((w) => w.id === id))).toBe(true);
      sets.add([...ids].sort().join(','));
    }
    // a pack with exactly questionCount words always plays every word (one set); a bigger pack varies
    if (listenEligible(words).length > LISTEN_CONFIG[grade].questionCount) expect(sets.size).toBeGreaterThan(5);
    else expect(sets.size).toBe(1);
  });
});

describe('createListenRound boundaries', () => {
  const config: ListenConfig = { questionCount: 3, choiceCount: 4, maxAttempts: 2, similarPercent: 0, rest: 'random' };

  it('fails when the pack has fewer usable words than questions (no repeated answers)', () => {
    const pack = [word('a'), word('b'), word('x', { pictureOk: false })];
    expect(createListenRound({ packWords: pack, config, rng: createSeededRng(1) })).toEqual({
      ok: false,
      reason: 'not_enough_words',
    });
  });

  it('fills missing choices from same-grade words of other packs', () => {
    const pack = [word('a'), word('b'), word('c')];
    const other = [word('d', { packId: 'g3-other' }), word('e', { packId: 'g3-other' })];
    const result = createListenRound({ packWords: pack, otherWords: other, config, rng: createSeededRng(4) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    assertRoundRules(result.questions, config);
    for (const q of result.questions) {
      // 2 pack words + 1 from the other pack; answers stay in the pack
      expect(q.answer.packId).toBe('g3-test');
      expect(q.choices.filter((c) => c.packId === 'g3-other')).toHaveLength(1);
    }
  });

  it('never borrows from another grade', () => {
    const pack = [word('a'), word('b'), word('c')];
    const other = [word('d', { grade: 1, packId: 'g1-x' }), word('e', { grade: 5, packId: 'g5-x' })];
    expect(createListenRound({ packWords: pack, otherWords: other, config, rng: createSeededRng(4) }).ok).toBe(false);
  });

  describe('a pack with fewer picture words than questions (e.g. the jobs pack)', () => {
    // Fixed, distinct emoji so no accidental picture clash depends on the shared emoji counter.
    const jobs = [
      word('j1', { grade: 5, packId: 'g5-jobs', emoji: '🐶' }),
      word('j2', { grade: 5, packId: 'g5-jobs', emoji: '🐱' }),
      word('jx', { grade: 5, pictureOk: false }),
    ];
    const fiveOf = (n: number, packId: string, grade: Grade) =>
      Array.from({ length: n }, (_, i) => word(`${packId}-${String(i)}`, { grade, packId, emoji: ['🍎', '🍌', '🍇', '🍓', '🦁', '🐘', '🐵', '🦆'][i] ?? '🐻' }));

    it('is topped up with same-grade picture words of other packs: all its own words are answers, the rest come from the others', () => {
      const others = fiveOf(8, 'g5-transport', 5);
      for (let seed = 1; seed <= 20; seed++) {
        const result = createListenRound({ packWords: jobs, otherWords: others, config, rng: createSeededRng(seed) });
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        assertRoundRules(result.questions, config);
        const answers = result.questions.map((q) => q.answer.id);
        expect(new Set(answers).size).toBe(3);
        expect(answers).toEqual(expect.arrayContaining(['j1', 'j2']));
        expect(result.questions.filter((q) => q.answer.packId === 'g5-transport')).toHaveLength(1);
      }
    });

    it('never tops up with words of another grade, and fails when the same grade cannot fill it', () => {
      const otherGrades = [...fiveOf(4, 'g4-town', 4), ...fiveOf(4, 'g6-nature', 6)];
      expect(createListenRound({ packWords: jobs, otherWords: otherGrades, config, rng: createSeededRng(1) })).toEqual({
        ok: false,
        reason: 'not_enough_words',
      });
      const mixed = [...otherGrades, ...fiveOf(1, 'g5-transport', 5)];
      expect(createListenRound({ packWords: jobs, otherWords: mixed, config, rng: createSeededRng(1) }).ok).toBe(false);
    });

    it('does not top up with a word that clashes with the pack (same picture / meaning / spelling)', () => {
      const clash = word('clash', { grade: 5, packId: 'g5-x', emoji: '🐶' });
      expect(createListenRound({ packWords: jobs, otherWords: [clash], config, rng: createSeededRng(1) }).ok).toBe(false);
    });

    it('an empty pack cannot say which grade to borrow from: not_enough_words', () => {
      expect(createListenRound({ packWords: [], otherWords: fiveOf(8, 'g3-other', 3), config, rng: createSeededRng(1) })).toEqual({
        ok: false,
        reason: 'not_enough_words',
      });
    });
  });

  it('exactly choiceCount usable words: works, every question shows the same set', () => {
    const pack = [word('a'), word('b'), word('c'), word('d')];
    const result = createListenRound({ packWords: pack, config, rng: createSeededRng(8) });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    for (const q of result.questions) expect([...ids(q.choices)].sort()).toEqual(['a', 'b', 'c', 'd']);
  });

  it('choiceCount - 1 usable words in total: fails', () => {
    const small: ListenConfig = { ...config, questionCount: 2 };
    const pack = [word('a'), word('b'), word('c')];
    expect(createListenRound({ packWords: pack, config: small, rng: createSeededRng(8) }).ok).toBe(false);
  });

  it('leaves out synonyms (same meaningKo), homographs (same spelling) and same pictures', () => {
    const answer = word('big', { meaningKo: '큰' });
    const synonym = word('large', { meaningKo: '큰' });
    const homograph = word('big-other', { word: 'Big', meaningKo: '다른 뜻' });
    const samePicture = word('pup', { emoji: answer.emoji ?? '' });
    const fine = [word('f1'), word('f2'), word('f3')];
    const pack = [answer, synonym, homograph, samePicture, ...fine];
    const one: ListenConfig = { questionCount: 7, choiceCount: 4, maxAttempts: 2, similarPercent: 0, rest: 'random' };
    for (let seed = 1; seed <= 50; seed++) {
      const result = createListenRound({ packWords: pack, config: one, rng: createSeededRng(seed) });
      expect(result.ok).toBe(true);
      if (!result.ok) continue;
      for (const q of result.questions) {
        for (const a of q.choices) for (const b of q.choices) if (a !== b) expect(wordsClash(a, b)).toBe(false);
      }
    }
  });

  it('rejects an invalid config', () => {
    const bad: ListenConfig = { ...config, choiceCount: 1 };
    expect(() => createListenRound({ packWords: [word('a')], config: bad, rng: createSeededRng(1) })).toThrow(RangeError);
    expect(() =>
      createListenRound({ packWords: [word('a')], config: { ...config, questionCount: 0 }, rng: createSeededRng(1) }),
    ).toThrow(RangeError);
  });
});

describe('distractor style', () => {
  // "cap" is curated as confusing with "cat" and looks alike; the others look nothing like "cat".
  const cat = word('cat', { distractors: ['cap'] });
  const cap = word('cap');
  const far = [word('elephant'), word('rhinoceros'), word('octopus'), word('butterfly')];
  const pack = [cat, cap, ...far];
  const choicesForCat = (similarPercent: number, rest: ListenConfig['rest'], seed: number) => {
    const config: ListenConfig = { questionCount: pack.length, choiceCount: 3, maxAttempts: 2, similarPercent, rest };
    const result = createListenRound({ packWords: pack, config, rng: createSeededRng(seed) });
    if (!result.ok) throw new Error('round failed');
    const q = result.questions.find((x) => x.answer.id === 'cat');
    if (!q) throw new Error('no cat question');
    return ids(q.choices);
  };

  it('similarity scores curated and look-alike words higher', () => {
    expect(similarity(cat, cap)).toBeGreaterThan(similarity(cat, word('elephant')));
  });

  it('100% confusing always offers the confusing word', () => {
    for (let seed = 1; seed <= 30; seed++) expect(choicesForCat(100, 'random', seed)).toContain('cap');
  });

  it('0% confusing + easy (1학년) avoids the confusing word while easier ones exist', () => {
    for (let seed = 1; seed <= 30; seed++) expect(choicesForCat(0, 'easy', seed)).not.toContain('cap');
  });

  it('0% confusing + random sometimes offers it and sometimes not', () => {
    const hits = Array.from({ length: 60 }, (_, i) => choicesForCat(0, 'random', i + 1).includes('cap'));
    expect(hits).toContain(true);
    expect(hits).toContain(false);
  });

  it('too few confusing words: the rest fills in instead of failing', () => {
    // "cat" has one confusing partner but 100% asks for 2 slots per question.
    for (let seed = 1; seed <= 30; seed++) expect(choicesForCat(100, 'random', seed)).toHaveLength(3);
  });
});

describe('confusing slots are counted over the whole round (ADR 0012 4절)', () => {
  // Three curated pairs: each word's only look-alike is its partner (spelled to share nothing else).
  const pairs: [string, string][] = [['aa', 'zzz'], ['bbbb', 'yy'], ['c', 'xxxxx']];
  const pack = pairs.flatMap(([a, b]) => [word(a, { distractors: [b] }), word(b, { distractors: [a] })]);
  const partnerOf = new Map(pairs.flatMap(([a, b]) => [[a, b], [b, a]] as const));
  const countHits = (percent: number, seed: number) => {
    const config: ListenConfig = { questionCount: 6, choiceCount: 3, maxAttempts: 2, similarPercent: percent, rest: 'random' };
    const result = createListenRound({ packWords: pack, config, rng: createSeededRng(seed) });
    if (!result.ok) throw new Error('round failed');
    return result.questions.filter((q) => ids(q.choices).includes(partnerOf.get(q.answer.id) ?? '')).length;
  };

  it('50% of 12 wrong slots = 6 confusing slots: every question shows its partner at 100%, never forced at 0%', () => {
    for (let seed = 1; seed <= 20; seed++) expect(countHits(100, seed)).toBe(6);
    // 0%: the partner appears by chance only, so not on every question for every seed
    const hits = Array.from({ length: 40 }, (_, i) => countHits(0, i + 1));
    expect(Math.min(...hits)).toBeLessThan(6);
  });

  it('17% of 12 slots rounds up to 3 slots: at least 3 questions show their partner', () => {
    for (let seed = 1; seed <= 30; seed++) expect(countHits(17, seed)).toBeGreaterThanOrEqual(3);
  });
});

describe('packs smaller than the grade needs (5~6학년 12문제·보기 5개)', () => {
  const small = (n: number) => Array.from({ length: n }, (_, i) => word(`s${i}`, { grade: 5 }));

  it('11 picture words cannot make a 12-question round: not_enough_words, nothing half-built', () => {
    for (const grade of [5, 6] as const) {
      expect(createListenRound({ packWords: small(11), config: LISTEN_CONFIG[grade], rng: createSeededRng(1) })).toEqual({
        ok: false,
        reason: 'not_enough_words',
      });
    }
  });

  it('12 words work for 12 questions (4 choices) but 5 choices need the same-grade words of other packs only if the pack is short', () => {
    const grade5 = createListenRound({ packWords: small(12), config: LISTEN_CONFIG[5], rng: createSeededRng(1) });
    expect(grade5.ok).toBe(true);
    const grade6 = createListenRound({ packWords: small(12), config: LISTEN_CONFIG[6], rng: createSeededRng(1) });
    expect(grade6.ok).toBe(true);
    if (grade6.ok) assertRoundRules(grade6.questions, LISTEN_CONFIG[6]);
  });

  it('words that do not count: pictureOk=false words do not fill the 12', () => {
    const pack = [...small(11), word('nopic', { pictureOk: false, grade: 5 })];
    expect(createListenRound({ packWords: pack, config: LISTEN_CONFIG[5], rng: createSeededRng(1) }).ok).toBe(false);
  });

  it('a short pack of 12 where choices clash (same picture) fails instead of repeating a picture', () => {
    const pack = small(12).map((w) => ({ ...w, emoji: '🐶' }));
    expect(createListenRound({ packWords: pack, config: LISTEN_CONFIG[6], rng: createSeededRng(1) }).ok).toBe(false);
  });
});

/* ---------- reducer ---------- */

const q = (answer: string, ...others: string[]): ListenQuestion => ({
  answer: word(answer),
  choices: [word(answer), ...others.map((o) => word(o))],
});
const CONFIG = LISTEN_CONFIG[3];
const run = (state: ListenState, ...actions: ListenAction[]) =>
  actions.reduce((s, a) => listenReducer(s, a, CONFIG), state);
const choose = (wordId: string): ListenAction => ({ type: 'choose', wordId });
const NEXT: ListenAction = { type: 'next' };
const START: ListenAction = { type: 'start' };

describe('listenReducer', () => {
  const questions = [q('a', 'b', 'c', 'd'), q('e', 'f', 'g', 'h'), q('i', 'j', 'k', 'l')];

  it('starts in ready, start moves to asking on question 1', () => {
    const s0 = createListenState(questions);
    expect(s0.phase).toBe('ready');
    expect(currentQuestion(s0)).toBeNull();
    const s1 = run(s0, START);
    expect(s1.phase).toBe('asking');
    expect(currentQuestion(s1)?.answer.id).toBe('a');
    expect(run(s1, START)).toBe(s1);
  });

  it('correct answer -> feedback/correct, then next question with a clean slate', () => {
    const s = run(createListenState(questions), START, choose('a'));
    expect(s.phase).toBe('feedback');
    expect(s.lastFeedback).toBe('correct');
    expect(s.results).toEqual([{ wordId: 'a', wrongTaps: 0, correct: true, firstTry: true }]);
    const n = run(s, NEXT);
    expect(n).toMatchObject({ phase: 'asking', index: 1, attempts: 0, wrongChoiceIds: [], lastFeedback: null });
  });

  it('one wrong tap -> retry on the same question; that card is dimmed and ignored afterwards', () => {
    const s = run(createListenState(questions), START, choose('b'));
    expect(s).toMatchObject({ phase: 'asking', index: 0, attempts: 1, wrongChoiceIds: ['b'], lastFeedback: 'retry' });
    expect(run(s, choose('b'))).toBe(s);
    const right = run(s, choose('a'));
    expect(right.lastFeedback).toBe('correct');
    expect(right.results).toEqual([{ wordId: 'a', wrongTaps: 1, correct: true, firstTry: false }]);
  });

  it('two wrong taps -> reveal the answer, counted as wrong, then next', () => {
    const s = run(createListenState(questions), START, choose('b'), choose('c'));
    expect(s).toMatchObject({ phase: 'feedback', lastFeedback: 'reveal', wrongChoiceIds: ['b', 'c'] });
    expect(s.results).toEqual([{ wordId: 'a', wrongTaps: 2, correct: false, firstTry: false }]);
    expect(run(s, choose('a'))).toBe(s); // no tapping during the reveal
    expect(run(s, NEXT).index).toBe(1);
  });

  it('ignores taps outside asking, unknown ids, and next outside feedback', () => {
    const ready = createListenState(questions);
    expect(run(ready, choose('a'))).toBe(ready);
    expect(run(ready, NEXT)).toBe(ready);
    const asking = run(ready, START);
    expect(run(asking, choose('zzz'))).toBe(asking);
    expect(run(asking, choose('e'))).toBe(asking); // a word of another question
    expect(run(asking, NEXT)).toBe(asking);
    const feedback = run(asking, choose('a'));
    expect(run(feedback, choose('a'))).toBe(feedback); // double tap
  });

  it('finishes after the last question and then ignores everything', () => {
    const done = run(createListenState(questions), START, choose('a'), NEXT, choose('e'), NEXT, choose('i'), NEXT);
    expect(done.phase).toBe('done');
    expect(currentQuestion(done)).toBeNull();
    for (const action of [START, NEXT, choose('a')]) expect(run(done, action)).toBe(done);
  });

  it('an empty round goes straight to done', () => {
    expect(run(createListenState([]), START).phase).toBe('done');
  });

  it('respects maxAttempts from the config', () => {
    const three: ListenConfig = { ...CONFIG, maxAttempts: 3 };
    let s = listenReducer(createListenState(questions), START, three);
    s = listenReducer(s, choose('b'), three);
    s = listenReducer(s, choose('c'), three);
    expect(s.lastFeedback).toBe('retry');
    s = listenReducer(s, choose('d'), three);
    expect(s.lastFeedback).toBe('reveal');
  });

  it('plays a whole generated round for every grade', () => {
    for (const grade of GRADES) {
      const config = LISTEN_CONFIG[grade];
      let s = listenReducer(createListenState(round(grade, 11)), START, config);
      while (s.phase !== 'done') {
        const question = currentQuestion(s);
        if (!question) throw new Error('no question');
        s = listenReducer(s, choose(question.answer.id), config);
        s = listenReducer(s, NEXT, config);
      }
      expect(s.results).toHaveLength(config.questionCount);
      expect(listenOutcome(s)?.stars).toBe(3);
    }
  });
});

/* ---------- outcome ---------- */

describe('listenOutcome', () => {
  const five = [q('a', 'x', 'y'), q('b', 'x', 'y'), q('c', 'x', 'y'), q('d', 'x', 'y'), q('e', 'x', 'y')];
  const config = LISTEN_CONFIG[1];
  const play = (plan: readonly ('first' | 'second' | 'reveal')[]) => {
    let s = listenReducer(createListenState(five), START, config);
    for (const step of plan) {
      const question = currentQuestion(s);
      if (!question) throw new Error('no question');
      if (step !== 'first') s = listenReducer(s, choose('x'), config);
      if (step === 'reveal') s = listenReducer(s, choose('y'), config);
      else s = listenReducer(s, choose(question.answer.id), config);
      s = listenReducer(s, NEXT, config);
    }
    return s;
  };

  it('is null until the round is done (a quit round earns nothing)', () => {
    expect(listenOutcome(createListenState(five))).toBeNull();
    expect(listenOutcome(play(['first', 'first']))).toBeNull();
  });

  it('counts first-try answers only; retried and revealed words go to review', () => {
    const outcome = listenOutcome(play(['first', 'second', 'reveal', 'first', 'first']));
    expect(outcome).toMatchObject({
      total: 5,
      correct: 3,
      stars: 2,
      knownWordIds: ['a', 'd', 'e'],
      reviewWordIds: ['b', 'c'],
    });
  });

  it('a perfect round has an empty review list and 3 stars', () => {
    expect(listenOutcome(play(['first', 'first', 'first', 'first', 'first']))).toMatchObject({
      correct: 5,
      stars: 3,
      reviewWordIds: [],
    });
  });

  it('star boundaries through real play: 4/5 = 3, 3/5 = 2, 2/5 = 1, 0/5 = 1 (finished round)', () => {
    expect(listenOutcome(play(['first', 'first', 'first', 'first', 'reveal']))?.stars).toBe(3);
    expect(listenOutcome(play(['first', 'first', 'first', 'second', 'reveal']))?.stars).toBe(2);
    expect(listenOutcome(play(['first', 'first', 'second', 'second', 'reveal']))?.stars).toBe(1);
    const allMissed = listenOutcome(play(['reveal', 'reveal', 'reveal', 'reveal', 'reveal']));
    expect(allMissed).toMatchObject({ correct: 0, stars: 1, knownWordIds: [] });
    expect(allMissed?.reviewWordIds).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
});

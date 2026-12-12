import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DictationFileJson, DictationSentence } from '../../data/dictationSchema';
import type { PackJson } from '../../data/schema';
import { FREE_PACK_IDS } from '../access/packs';
import { GRADES, type Grade } from '../grade';
import { createSeededRng } from '../random';
import { createDictationRound, dictationEligible } from './dictationRound';

const realGrade = (grade: Grade): DictationSentence[] =>
  (JSON.parse(readFileSync(new URL(`../../data/dictation/sentences-g${String(grade)}.json`, import.meta.url), 'utf8')) as DictationFileJson).sentences.map(
    (s) => ({ ...s, grade }),
  );
const REAL = Object.fromEntries(GRADES.map((g) => [g, realGrade(g)])) as Record<Grade, DictationSentence[]>;

let n = 0;
/** A made-up sentence: `words` as given, spelled word = the last one for grades 1~4. */
function sen(grade: Grade, words: string[], extra: Partial<DictationSentence> = {}): DictationSentence {
  n += 1;
  return {
    id: `s${String(grade)}-${String(n).padStart(3, '0')}`,
    grade,
    words,
    end: '.',
    ko: '뜻',
    emoji: '🐶',
    ...(grade <= 4 ? { spell: { index: words.length - 1 } } : {}),
    source: 'original',
    addedAt: '2026-12-06',
    ...extra,
  };
}
/** `count` grade sentences with `size` words each and different last words. */
const many = (grade: Grade, count: number, size = 3, extra: Partial<DictationSentence> = {}) =>
  Array.from({ length: count }, (_, i) => sen(grade, ['The', ...Array.from({ length: size - 2 }, () => 'big'), `cat${'s'.repeat(i)}`.slice(0, 3) + String.fromCharCode(97 + i)], extra));

describe('createDictationRound: length and candidates (D1, D11)', () => {
  it.each(GRADES)('grade %i: 5 sentences in grades 1~2, 6 in grades 3~6, from the real data, no id twice', (grade) => {
    const r = createDictationRound({ grade, sentences: REAL[grade], rng: createSeededRng(1) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.questions).toHaveLength(grade <= 2 ? 5 : 6);
    const ids = r.questions.map((q) => q.sentence.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(r.questions.every((q) => q.sentence.grade === grade)).toBe(true);
  });

  it('the same seed builds the same round; another seed another one', () => {
    const a = createDictationRound({ grade: 3, sentences: REAL[3], rng: createSeededRng(42) });
    const b = createDictationRound({ grade: 3, sentences: REAL[3], rng: createSeededRng(42) });
    const c = createDictationRound({ grade: 3, sentences: REAL[3], rng: createSeededRng(43) });
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
  });

  it('boundary: exactly 5 (grade 1) / 6 (grade 3) sentences make a round; one fewer is not enough', () => {
    expect(createDictationRound({ grade: 1, sentences: many(1, 5), rng: createSeededRng(1) }).ok).toBe(true);
    expect(createDictationRound({ grade: 1, sentences: many(1, 4), rng: createSeededRng(1) })).toEqual({ ok: false, reason: 'not_enough' });
    expect(createDictationRound({ grade: 3, sentences: many(3, 6), rng: createSeededRng(1) }).ok).toBe(true);
    expect(createDictationRound({ grade: 3, sentences: many(3, 5), rng: createSeededRng(1) })).toEqual({ ok: false, reason: 'not_enough' });
    expect(createDictationRound({ grade: 3, sentences: [], rng: createSeededRng(1) })).toEqual({ ok: false, reason: 'not_enough' });
  });

  it('disabled sentences, repeated ids and repeated texts are never asked; no sentence comes twice (not even in a row)', () => {
    const base = many(2, 4, 3);
    const off = sen(2, ['A', 'big', 'dog'], { disabled: true });
    const dupId = { ...base[0], words: ['Other', 'words', 'here'] } as DictationSentence;
    const dupText = sen(2, ['THE', ...(base[1]?.words.slice(1) ?? [])]);
    const lone = sen(2, ['I', 'see', 'you']);
    const r = createDictationRound({ grade: 2, sentences: [...base, off, dupId, dupText, lone], rng: createSeededRng(3) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const ids = r.questions.map((q) => q.sentence.id);
    expect(ids).not.toContain(off.id);
    expect(ids).not.toContain(dupText.id);
    expect(new Set(ids).size).toBe(5);
    for (let i = 1; i < ids.length; i += 1) expect(ids[i]).not.toBe(ids[i - 1]);
    expect(dictationEligible([...base, off, dupId], 2).map((s) => s.id)).toEqual(base.map((s) => s.id));
  });

  it('too few of the grade: topped up from the grade below, never from above', () => {
    const own = many(3, 4, 4);
    const below = many(2, 3, 3);
    const above = many(4, 10, 4);
    const r = createDictationRound({ grade: 3, sentences: [...own, ...below, ...above], rng: createSeededRng(5) });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const grades = r.questions.map((q) => q.sentence.grade);
    expect(grades.filter((g) => g === 3)).toHaveLength(4);
    expect(grades.filter((g) => g === 2)).toHaveLength(2);
    expect(grades).not.toContain(4);
    expect(createDictationRound({ grade: 3, sentences: [...many(3, 3, 4), ...many(2, 2, 3), ...above], rng: createSeededRng(5) }).ok).toBe(false);
    expect(createDictationRound({ grade: 1, sentences: [...many(1, 4), ...many(2, 9)], rng: createSeededRng(5) }).ok).toBe(false);
  });

  it('the first sentence is one of the shortest of the grade', () => {
    for (const grade of GRADES) {
      for (const seed of [1, 2, 3, 4, 5]) {
        const r = createDictationRound({ grade, sentences: REAL[grade], rng: createSeededRng(seed) });
        if (!r.ok) throw new Error('no round');
        const fewest = Math.min(...REAL[grade].filter((s) => s.disabled !== true).map((s) => s.words.length));
        expect(r.questions[0]?.sentence.words.length).toBe(fewest);
      }
    }
  });
});

describe('createDictationRound: pack first (ADR 0017 14-8)', () => {
  it('sentences of the picked pack come first; too few are topped up with the grade others (free pack short)', () => {
    const linked = many(3, 3, 4, { packId: 'g3-school' });
    const others = many(3, 10, 4, { packId: 'g3-zoo' });
    const r = createDictationRound({ grade: 3, sentences: [...others, ...linked], packId: 'g3-school', rng: createSeededRng(9) });
    if (!r.ok) throw new Error('no round');
    const ids = new Set(r.questions.map((q) => q.sentence.id));
    expect(linked.every((s) => ids.has(s.id))).toBe(true);
    expect(r.questions).toHaveLength(6);
  });

  it('a sentence whose wordIds meet the pack words counts as linked', () => {
    const linked = many(3, 6, 4, { packId: 'g3-zoo', wordIds: ['ruler'] });
    const others = many(3, 10, 4, { packId: 'g3-zoo', wordIds: ['lion'] });
    const r = createDictationRound({ grade: 3, sentences: [...others, ...linked], packId: 'g3-school', packWordIds: new Set(['ruler']), rng: createSeededRng(9) });
    if (!r.ok) throw new Error('no round');
    expect(r.questions.every((q) => q.sentence.wordIds?.includes('ruler'))).toBe(true);
  });

  it.each(GRADES)('grade %i: the free pack alone fills a whole round from the real data', (grade) => {
    const packId = FREE_PACK_IDS[grade][0] ?? '';
    const pack = JSON.parse(readFileSync(new URL(`../../data/packs/${packId}.json`, import.meta.url), 'utf8')) as PackJson;
    const packWordIds = new Set(pack.words.map((w) => w.id));
    const r = createDictationRound({ grade, sentences: REAL[grade], packId, packWordIds, rng: createSeededRng(11) });
    if (!r.ok) throw new Error('no round');
    expect(r.questions.every((q) => q.sentence.packId === packId || (q.sentence.wordIds ?? []).some((id) => packWordIds.has(id)))).toBe(true);
    const linked = REAL[grade].filter((x) => x.packId === packId || (x.wordIds ?? []).some((id) => packWordIds.has(id)));
    expect(r.questions[0]?.sentence.words.length).toBe(Math.min(...linked.map((x) => x.words.length)));
  });
});

describe('createDictationRound: review sentences (D10)', () => {
  const pool = many(3, 12, 4);
  const id = (i: number) => pool[i]?.id ?? '';

  it('grades 3~6: at most 2, oldest first, in the front half after the first sentence', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const r = createDictationRound({ grade: 3, sentences: pool, review: [id(9), 'gone-id', id(8), id(7)], rng: createSeededRng(seed) });
      if (!r.ok) throw new Error('no round');
      const at = r.questions.flatMap((q, i) => (q.review ? [i] : []));
      expect(at).toHaveLength(2);
      expect(at.every((i) => i >= 1 && i <= 3)).toBe(true);
      expect(r.questions.filter((q) => q.review).map((q) => q.sentence.id).sort()).toEqual([id(8), id(9)].sort());
      expect(new Set(r.questions.map((q) => q.sentence.id)).size).toBe(6);
    }
  });

  it('grades 1~2: at most 1', () => {
    const g1 = many(1, 10);
    const r = createDictationRound({ grade: 1, sentences: g1, review: g1.map((s) => s.id), rng: createSeededRng(4) });
    if (!r.ok) throw new Error('no round');
    expect(r.questions.filter((q) => q.review).map((q) => q.sentence.id)).toEqual([g1[0]?.id]);
  });

  it('only the current grade, not disabled; old word ids and other grades are skipped and the list is not changed', () => {
    const lower = many(2, 2, 3);
    const off = sen(3, ['The', 'big', 'red', 'dogz'], { disabled: true });
    const review = ['dog', lower[0]?.id ?? '', off.id, 's3-999'];
    const r = createDictationRound({ grade: 3, sentences: [...pool, ...lower, off], review, rng: createSeededRng(2) });
    if (!r.ok) throw new Error('no round');
    expect(r.questions.some((q) => q.review)).toBe(false);
    expect(review).toEqual(['dog', lower[0]?.id ?? '', off.id, 's3-999']);
  });

  it('with one review sentence only one is mixed in; none when the list is empty or damaged', () => {
    const one = createDictationRound({ grade: 3, sentences: pool, review: [id(2)], rng: createSeededRng(2) });
    expect(one.ok && one.questions.filter((q) => q.review)).toHaveLength(1);
    const none = createDictationRound({ grade: 3, sentences: pool, review: [], rng: createSeededRng(2) });
    expect(none.ok && none.questions.filter((q) => q.review)).toHaveLength(0);
    const odd = createDictationRound({ grade: 3, sentences: pool, review: ['', 'x'.repeat(64), id(3), id(3)], rng: createSeededRng(2) });
    expect(odd.ok && odd.questions.filter((q) => q.review).map((q) => q.sentence.id)).toEqual([id(3)]);
  });

  it('a review sentence is not asked twice when it would also be a new pick', () => {
    const small = many(3, 6, 4);
    const r = createDictationRound({ grade: 3, sentences: small, review: [small[0]?.id ?? '', small[1]?.id ?? ''], rng: createSeededRng(1) });
    if (!r.ok) throw new Error('no round');
    expect(new Set(r.questions.map((q) => q.sentence.id)).size).toBe(6);
  });
});

describe('questions (ADR 0018 7절: no cards, no spelling step)', () => {
  it.each(GRADES)('grade %i: a question is the sentence and its review flag only', (grade) => {
    const r = createDictationRound({ grade, sentences: REAL[grade], rng: createSeededRng(1) });
    if (!r.ok) throw new Error('no round');
    for (const q of r.questions) expect(Object.keys(q).sort()).toEqual(['review', 'sentence']);
  });
});

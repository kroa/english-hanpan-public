import { describe, expect, it } from 'vitest';
import type { UnitSentence, UnitWord } from '../../data/courseSchema';
import { createSeededRng } from '../random';
import { isCorrectChoice } from './choice';
import {
  buildBlank,
  buildListen,
  buildOrder,
  buildReviewRound,
  buildUnitRound,
  isOrderCorrect,
  orderAnswerIds,
  REVIEW_ROUND_SIZE,
  spreadTypes,
  tokenize,
  UNIT_ROUND_SIZE,
  type UnitQuestion,
} from './courseQuestions';

const rightText = (q: { readonly options: readonly string[]; readonly answer: number } | null): string => {
  if (!q) throw new Error('expected a question');
  return q.options[q.answer] ?? '';
};
const EN = ['subject', 'homework', 'library', 'classmate', 'exam', 'notebook', 'teacher', 'lunchtime', 'club', 'schedule'];
const words: UnitWord[] = EN.map((en, i) => ({ id: `w${String(i)}`, en, ko: `뜻${String(i)}`, exampleEn: `I like my ${en} very much.`, exampleKo: `예문${String(i)}` }));
const sentences: UnitSentence[] = [
  { id: 's0', en: 'My favorite subject is science.', ko: '문장0' },
  { id: 's1', en: 'I finish my homework before dinner.', ko: '문장1' },
  { id: 's2', en: 'We go to the library after school.', ko: '문장2' },
  { id: 's3', en: 'The teacher gave us an exam.', ko: '문장3' },
  { id: 's4', en: 'Our classmate joined the club.', ko: '문장4' },
];

describe('tokenize', () => {
  it('splits on whitespace and drops empties', () => {
    expect(tokenize('  I  like   it. ')).toEqual(['I', 'like', 'it.']);
    expect(tokenize('')).toEqual([]);
  });
});

describe('buildOrder', () => {
  it('shuffles the words so they are never already in order and the right sequence is accepted', () => {
    for (let seed = 0; seed < 40; seed++) {
      const q = buildOrder(sentences[1] as UnitSentence, createSeededRng(seed));
      expect(q).not.toBeNull();
      if (!q) continue;
      expect(q.chips.map((c) => c.text)).not.toEqual(q.answer);
      expect([...q.chips.map((c) => c.text)].sort()).toEqual([...q.answer].sort());
      expect(q.prompt).toBe('문장1');
      expect(isOrderCorrect(q, orderAnswerIds(q))).toBe(true);
    }
  });
  it('length boundaries: 2 words and 11 words are skipped, 3 and 10 are built', () => {
    const make = (n: number): UnitSentence => ({ id: 'x', en: Array.from({ length: n }, (_, i) => `w${String(i)}`).join(' '), ko: '뜻' });
    expect(buildOrder(make(2), createSeededRng(1))).toBeNull();
    expect(buildOrder(make(3), createSeededRng(1))).not.toBeNull();
    expect(buildOrder(make(10), createSeededRng(1))).not.toBeNull();
    expect(buildOrder(make(11), createSeededRng(1))).toBeNull();
  });
  it('a sentence of one repeated word cannot be shuffled and is skipped', () => {
    expect(buildOrder({ id: 'x', en: 'go go go', ko: '가' }, createSeededRng(1))).toBeNull();
  });
  it('grades: wrong order, too few, too many, repeated chip and an unknown chip are all wrong', () => {
    const q = buildOrder({ id: 'x', en: 'I like red apples', ko: '뜻' }, createSeededRng(3));
    if (!q) throw new Error('expected a question');
    const right = orderAnswerIds(q);
    expect(isOrderCorrect(q, right)).toBe(true);
    expect(isOrderCorrect(q, [...right].reverse())).toBe(false);
    expect(isOrderCorrect(q, right.slice(0, 3))).toBe(false);
    expect(isOrderCorrect(q, [...right, 9])).toBe(false);
    expect(isOrderCorrect(q, [right[0] ?? 0, right[0] ?? 0, right[2] ?? 0, right[3] ?? 0])).toBe(false);
    expect(isOrderCorrect(q, [])).toBe(false);
  });
  it('equal words are interchangeable', () => {
    const q = buildOrder({ id: 'x', en: 'the cat and the dog', ko: '뜻' }, createSeededRng(5));
    if (!q) throw new Error('expected a question');
    const theIds = q.chips.filter((c) => c.text === 'the').map((c) => c.id);
    const swapped = orderAnswerIds(q).map((id) => (id === theIds[0] ? (theIds[1] ?? id) : id === theIds[1] ? (theIds[0] ?? id) : id));
    expect(isOrderCorrect(q, swapped)).toBe(true);
  });
});

describe('buildListen', () => {
  it('reads the word (speak), never shows it in the prompt, and offers 4 distinct English words', () => {
    const q = buildListen(words[2] as UnitWord, words, createSeededRng(7));
    expect(q?.kind).toBe('listen-word');
    expect(q?.speak).toBe('library');
    expect(q?.prompt).not.toContain('library');
    expect(rightText(q)).toBe('library');
    expect(new Set(q?.options).size).toBe(4);
    expect(q?.itemType).toBe('word');
  });
  it('needs 3 other distinct words: 4 words work, 3 words give null', () => {
    expect(buildListen(words[0] as UnitWord, words.slice(0, 4), createSeededRng(1))).not.toBeNull();
    expect(buildListen(words[0] as UnitWord, words.slice(0, 3), createSeededRng(1))).toBeNull();
  });
});

describe('buildBlank', () => {
  it('blanks a unit word, keeps punctuation, and counts for that word', () => {
    const q = buildBlank(sentences[0] as UnitSentence, words, sentences, createSeededRng(2));
    expect(q?.kind).toBe('fill-blank');
    expect(q?.prompt).toBe('My favorite ____ is science.');
    expect(rightText(q)).toBe('subject');
    expect(q?.itemType).toBe('word');
    expect(q?.itemId).toBe('w0');
    expect(q?.hint).toBe('문장0');
    expect(new Set(q?.options.map((o) => o.toLowerCase())).size).toBe(4);
  });
  it('a sentence without a unit word blanks a long word and counts for the sentence', () => {
    const q = buildBlank({ id: 's9', en: 'Please open the window.', ko: '창문 열어 줘.' }, words, sentences, createSeededRng(4));
    expect(q?.itemType).toBe('sentence');
    expect(q?.itemId).toBe('s9');
    expect(['Please', 'open', 'window']).toContain(rightText(q));
  });
  it('a sentence of only short words has no blank', () => {
    expect(buildBlank({ id: 's9', en: 'I am ok.', ko: '난 괜찮아.' }, [], sentences, createSeededRng(4))).toBeNull();
  });
  it('wrong options follow the answer capitalization and never repeat the answer', () => {
    for (let seed = 0; seed < 30; seed++) {
      const q = buildBlank({ id: 'c', en: 'Library time is fun.', ko: '뜻' }, words, sentences, createSeededRng(seed));
      expect(q).not.toBeNull();
      if (!q) continue;
      expect(q.options.every((o) => /^[A-Z]/.test(o) === /^[A-Z]/.test(rightText(q)))).toBe(true);
      expect(isCorrectChoice(q, q.answer)).toBe(true);
    }
  });
  it('`only` forces the blank onto that word and gives null when the sentence lacks it', () => {
    const w = words[3] as UnitWord;
    const q = buildBlank({ id: w.id, en: w.exampleEn ?? '', ko: w.exampleKo ?? '' }, words, [], createSeededRng(1), w);
    expect(rightText(q)).toBe('classmate');
    expect(q?.prompt).toBe('I like my ____ very much.');
    expect(buildBlank({ id: 'z', en: 'Nothing here.', ko: '없음' }, words, [], createSeededRng(1), w)).toBeNull();
  });
});

describe('buildUnitRound', () => {
  const kinds = (qs: readonly UnitQuestion[]) => qs.map((q) => q.kind);
  it('builds 10 questions mixing all 6 types evenly when speech works', () => {
    const qs = buildUnitRound(words, sentences, createSeededRng(11), { listen: true });
    expect(qs).toHaveLength(UNIT_ROUND_SIZE);
    const count = (k: string) => kinds(qs).filter((x) => x === k).length;
    expect(count('order')).toBe(2);
    expect(count('fill-blank')).toBe(2);
    expect(count('listen-word')).toBe(2);
    expect(count('word-en-ko')).toBe(2);
    expect(count('word-ko-en')).toBe(1);
    expect(count('sentence-en-ko')).toBe(1);
  });
  it('without speech there is no listen question and the round is still 10', () => {
    for (let seed = 0; seed < 20; seed++) {
      const qs = buildUnitRound(words, sentences, createSeededRng(seed), { listen: false });
      expect(qs).toHaveLength(UNIT_ROUND_SIZE);
      expect(kinds(qs)).not.toContain('listen-word');
    }
  });
  it('the same type is never next to itself, ids are unique, every choice has 4 distinct options', () => {
    for (let seed = 0; seed < 50; seed++) {
      const qs = buildUnitRound(words, sentences, createSeededRng(seed), { listen: seed % 2 === 0 });
      expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
      qs.forEach((q, i) => {
        if (i > 0) expect(q.kind).not.toBe(qs[i - 1]?.kind);
        if (q.kind !== 'order') {
          expect(new Set(q.options).size).toBe(4);
          expect(isCorrectChoice(q, q.answer)).toBe(true);
        }
      });
    }
  });
  it('is the same for the same seed', () => {
    const a = buildUnitRound(words, sentences, createSeededRng(5), { listen: true });
    const b = buildUnitRound(words, sentences, createSeededRng(5), { listen: true });
    expect(a).toEqual(b);
  });
  it('a small unit gives fewer questions, a unit with too-long sentences replaces the order type with basics', () => {
    expect(buildUnitRound(words.slice(0, 4), sentences.slice(0, 1), createSeededRng(1), { listen: true }).length).toBeLessThan(UNIT_ROUND_SIZE);
    expect(buildUnitRound([], [], createSeededRng(1), { listen: true })).toEqual([]);
    const long = sentences.map((s) => ({ ...s, en: `${s.en} one two three four five six seven eight` }));
    const qs = buildUnitRound(words, long, createSeededRng(1), { listen: true });
    expect(kinds(qs)).not.toContain('order');
    expect(qs).toHaveLength(UNIT_ROUND_SIZE);
  });
  it('results are saved by word for word-based questions and by sentence for sentence-based ones', () => {
    for (const q of buildUnitRound(words, sentences, createSeededRng(8), { listen: true })) {
      const expected = q.kind === 'order' || q.kind === 'sentence-en-ko' ? 'sentence' : q.itemId.startsWith('w') ? 'word' : 'sentence';
      expect(q.itemType).toBe(expected);
    }
  });
});

describe('spreadTypes', () => {
  const q = (kind: string, n: number): UnitQuestion[] => Array.from({ length: n }, (_, i) => ({ id: `${kind}${String(i)}`, kind, itemType: 'word', itemId: `${kind}${String(i)}`, prompt: '', options: ['a', 'b', 'c', 'd'], answer: 0 }) as UnitQuestion);
  it('keeps every question and separates equal types when possible', () => {
    const out = spreadTypes([q('word-en-ko', 3), q('fill-blank', 3)], createSeededRng(1));
    expect(out).toHaveLength(6);
    out.forEach((x, i) => {
      if (i > 0) expect(x.kind).not.toBe(out[i - 1]?.kind);
    });
  });
  it('one type only is returned as is', () => {
    expect(spreadTypes([q('word-en-ko', 3)], createSeededRng(1))).toHaveLength(3);
    expect(spreadTypes([], createSeededRng(1))).toEqual([]);
  });
});

describe('buildReviewRound', () => {
  it('makes one question per review word, at most 10, skipping unknown ids and repeats', () => {
    const ids = ['w0', 'w1', 'nope', 'w1', 'w2'];
    const qs = buildReviewRound(ids, words, createSeededRng(3), { listen: true });
    expect(qs).toHaveLength(3);
    expect(new Set(qs.map((q) => q.itemId))).toEqual(new Set(['w0', 'w1', 'w2']));
  });
  it('11 review words give 10 questions (boundary), the oldest first', () => {
    const many: UnitWord[] = Array.from({ length: 12 }, (_, i) => ({ id: `r${String(i)}`, en: `word${String(i)}`, ko: `뜻${String(i)}` }));
    const qs = buildReviewRound(many.slice(0, 11).map((w) => w.id), many, createSeededRng(3), { listen: false });
    expect(qs).toHaveLength(REVIEW_ROUND_SIZE);
    expect(qs.map((q) => q.itemId)).not.toContain('r10');
    expect(buildReviewRound(many.slice(0, 10).map((w) => w.id), many, createSeededRng(3), { listen: false })).toHaveLength(10);
  });
  it('is empty with no review words, and uses only 4-choice kinds', () => {
    expect(buildReviewRound([], words, createSeededRng(1), { listen: true })).toEqual([]);
    expect(buildReviewRound(undefined as unknown as string[], words, createSeededRng(1), { listen: true }).length).toBe(0);
    const qs = buildReviewRound(words.map((w) => w.id), words, createSeededRng(2), { listen: true });
    expect(qs.every((q) => q.kind !== 'order' && q.itemType === 'word')).toBe(true);
    expect(qs.some((q) => q.kind === 'listen-word')).toBe(true);
    expect(qs.some((q) => q.kind === 'fill-blank')).toBe(true);
  });
  it('without speech there is no listen question; a word without an example falls back to a basic question; a tiny pool gives no question', () => {
    const plain: UnitWord[] = words.map((w) => ({ id: w.id, en: w.en, ko: w.ko }));
    const qs = buildReviewRound(plain.map((w) => w.id), plain, createSeededRng(2), { listen: false });
    expect(qs.every((q) => q.kind === 'word-en-ko' || q.kind === 'word-ko-en')).toBe(true);
    expect(buildReviewRound(['w0'], words.slice(0, 3), createSeededRng(2), { listen: true })).toEqual([]);
  });
});

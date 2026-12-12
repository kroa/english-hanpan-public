import { describe, expect, it } from 'vitest';
import type { UnitSentence, UnitWord } from '../../data/courseSchema';
import { createSeededRng } from '../random';
import { buildUnitQuestions, isCorrectChoice } from './choice';

const words: UnitWord[] = Array.from({ length: 8 }, (_, i) => ({ id: `w${String(i)}`, en: `en${String(i)}`, ko: `뜻${String(i)}` }));
const sentences: UnitSentence[] = Array.from({ length: 4 }, (_, i) => ({ id: `s${String(i)}`, en: `Sentence ${String(i)}.`, ko: `문장${String(i)}` }));

describe('buildUnitQuestions', () => {
  it('builds 10 questions: 4 en-ko, 4 ko-en, 2 sentences', () => {
    const qs = buildUnitQuestions(words, sentences, createSeededRng(1));
    expect(qs.map((q) => q.kind).sort()).toEqual([...Array<string>(4).fill('word-en-ko'), ...Array<string>(4).fill('word-ko-en'), ...Array<string>(2).fill('sentence-en-ko')].sort());
  });
  it('each question has 4 distinct options, the answer index points at the right text, and ids are unique', () => {
    for (let seed = 0; seed < 20; seed++) {
      const qs = buildUnitQuestions(words, sentences, createSeededRng(seed));
      expect(new Set(qs.map((q) => q.id)).size).toBe(qs.length);
      for (const q of qs) {
        expect(new Set(q.options).size).toBe(4);
        const src = [...words, ...sentences].find((i) => i.id === q.itemId);
        const expected = q.kind === 'word-ko-en' ? src?.en : src?.ko;
        expect(q.options[q.answer]).toBe(expected);
        expect(q.prompt).toBe(q.kind === 'word-ko-en' ? src?.ko : src?.en);
        expect(isCorrectChoice(q, q.answer)).toBe(true);
        expect(isCorrectChoice(q, (q.answer + 1) % 4)).toBe(false);
      }
    }
  });
  it('same seed gives the same round', () => {
    expect(buildUnitQuestions(words, sentences, createSeededRng(7))).toEqual(buildUnitQuestions(words, sentences, createSeededRng(7)));
  });
  it('skips questions that cannot get 3 wrong options (duplicate texts, too few items)', () => {
    const same = words.map((w) => ({ ...w, ko: '같음' }));
    expect(buildUnitQuestions(same, sentences, createSeededRng(1)).filter((q) => q.kind === 'word-en-ko')).toEqual([]);
    expect(buildUnitQuestions(words, sentences.slice(0, 3), createSeededRng(1)).filter((q) => q.kind === 'sentence-en-ko')).toEqual([]);
  });
});

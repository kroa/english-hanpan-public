import { describe, expect, it } from 'vitest';
import { isPerfectRound, longestFirstTryRun, roundOutcome, type QuestionResult } from './round';

const r = (id: string, firstTry: boolean): QuestionResult => ({
  wordId: id,
  wrongTaps: firstTry ? 0 : 1,
  correct: firstTry,
  firstTry,
});
const make = (flags: readonly boolean[]) => flags.map((f, i) => r(`w${i}`, f));

describe('isPerfectRound', () => {
  it('needs every question first try and at least 5 questions', () => {
    expect(isPerfectRound(make([true, true, true, true, true]), 5)).toBe(true);
    expect(isPerfectRound(make([true, true, true, true]), 4)).toBe(false);
    expect(isPerfectRound(make([true, true, true, true, false]), 5)).toBe(false);
    expect(isPerfectRound(make([false, true, true, true, true]), 5)).toBe(false);
  });
  it('is false when the round was left early (fewer results than questions)', () => {
    expect(isPerfectRound(make([true, true, true, true, true]), 10)).toBe(false);
  });
});

describe('longestFirstTryRun', () => {
  it('counts the longest first-try stretch', () => {
    expect(longestFirstTryRun([])).toBe(0);
    expect(longestFirstTryRun(make([true, true, true, true, false, true]))).toBe(4);
    expect(longestFirstTryRun(make([true, false, true, true, true, true, true]))).toBe(5);
  });
});

describe('roundOutcome', () => {
  it('builds stars, word lists, perfect and best run', () => {
    const o = roundOutcome(make([true, true, true, true, true]));
    expect(o).toMatchObject({ total: 5, correct: 5, stars: 3, perfect: true, bestRun: 5, reviewWordIds: [] });
    const miss = roundOutcome(make([true, true, true, true, false]));
    expect(miss.perfect).toBe(false);
    expect(miss.reviewWordIds).toEqual(['w4']);
    expect(miss.bestRun).toBe(4);
  });
});

describe('roundOutcome with sentence results (ADR 0017 14-5)', () => {
  const s = (id: string, firstTry: boolean, correct = firstTry): QuestionResult => ({ sentenceId: id, wrongTaps: firstTry ? 0 : 1, correct, firstTry });

  it('"다시 볼 문장" = sentences not answered first try; word lists stay empty', () => {
    const o = roundOutcome([s('s1-001', true), s('s1-002', false, true), s('s1-003', false, false), s('s1-004', true), s('s1-005', true)]);
    expect(o.reviewSentenceIds).toEqual(['s1-002', 's1-003']);
    expect(o.knownWordIds).toEqual([]);
    expect(o.reviewWordIds).toEqual([]);
    expect(o).toMatchObject({ total: 5, correct: 3, stars: 2, perfect: false, bestRun: 2 });
  });

  it('word rounds keep an empty sentence list', () => {
    expect(roundOutcome(make([true, false])).reviewSentenceIds).toEqual([]);
  });

  it('star boundaries of a 5-sentence round: 4/3/2 first-try -> 3/2/1 (D12)', () => {
    const round = (n: number) => roundOutcome(Array.from({ length: 5 }, (_, i) => s(`s1-00${String(i + 1)}`, i < n)));
    expect([5, 4, 3, 2, 0].map((n) => round(n).stars)).toEqual([3, 3, 2, 1, 1]);
  });

  it('star boundaries of a 6-sentence round: 5/4/2 first-try -> 3/2/1 (D12)', () => {
    const round = (n: number) => roundOutcome(Array.from({ length: 6 }, (_, i) => s(`s3-00${String(i + 1)}`, i < n)));
    expect([6, 5, 4, 3, 2, 0].map((n) => round(n).stars)).toEqual([3, 3, 2, 2, 1, 1]);
  });
});

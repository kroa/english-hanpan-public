import { describe, expect, it } from 'vitest';
import { roundOutcome, type QuestionResult } from './game/round';
import { emptyProgress, type Progress } from './learning';
import { settleRound } from './settleRound';

const NOW = new Date('2026-11-22T03:00:00Z');
type Kind = 'first' | 'second' | 'reveal';
const base = (kind: Kind) => ({ wrongTaps: kind === 'first' ? 0 : kind === 'second' ? 1 : 2, correct: kind !== 'reveal', firstTry: kind === 'first' });
const sen = (id: string, kind: Kind): QuestionResult => ({ sentenceId: id, ...base(kind) });
const word = (id: string, kind: Kind): QuestionResult => ({ wordId: id, ...base(kind) });
const settle = (progress: Progress, game: string, results: QuestionResult[]) =>
  settleRound({ progress, outcome: roundOutcome(results), packId: 'g3-school', game: game as 'listen', catalog: [], band: '3-4', decor: [], seasons: [], now: NOW }).progress;

describe('settleRound: review list (dictation only, sentence ids)', () => {
  const results = [sen('s3-001', 'reveal'), sen('s3-002', 'second'), sen('s3-003', 'first'), sen('s3-004', 'reveal')];

  it('a dictation round adds the revealed sentences and removes the ones answered without a reveal', () => {
    const before: Progress = { ...emptyProgress(), review: ['s3-002', 's3-003', 's5-009'] };
    expect(settle(before, 'dictation', results).review).toEqual(['s5-009', 's3-001', 's3-004']);
  });

  it('works from a record without the field; old word ids in the list are dropped', () => {
    expect(settle(emptyProgress(), 'dictation', results).review).toEqual(['s3-001', 's3-004']);
    expect(settle({ ...emptyProgress(), review: ['dog', 'cat'] }, 'dictation', results).review).toEqual(['s3-001', 's3-004']);
  });

  it('listen and spelling rounds do not touch the list (or create it)', () => {
    const words = [word('a', 'reveal'), word('b', 'first')];
    const before: Progress = { ...emptyProgress(), review: ['dog', 's3-001'] };
    expect(settle(before, 'listen', words).review).toEqual(['dog', 's3-001']);
    expect(settle(before, 'spelling', words).review).toEqual(['dog', 's3-001']);
    expect('review' in settle(emptyProgress(), 'listen', words)).toBe(false);
  });

  it('is saved together with the round: stars, the day count and the dictation game count are in the same record', () => {
    const p = settle(emptyProgress(), 'dictation', results);
    expect(p.stars).toBeGreaterThan(0);
    expect(p.days['2026-11-22']?.plays).toBe(1);
    expect(p.days['2026-11-22']?.total).toBe(4);
  });
});

describe('settleRound: word statistics (ADR 0017 14-5)', () => {
  it('a sentence round leaves progress.words unchanged', () => {
    const before: Progress = { ...emptyProgress(), words: { dog: { c: 2, w: 1, last: '2026-11-20', first: '2026-11-19' } } };
    const p = settle(before, 'dictation', [sen('s1-001', 'reveal'), sen('s1-002', 'first')]);
    expect(p.words).toEqual(before.words);
  });

  it('word rounds still count every word', () => {
    const p = settle(emptyProgress(), 'listen', [word('dog', 'first'), word('cat', 'reveal')]);
    expect(Object.keys(p.words).sort()).toEqual(['cat', 'dog']);
    expect(p.words.dog?.c).toBe(1);
    expect(p.words.cat?.w).toBe(1);
  });
});

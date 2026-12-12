import { describe, expect, it } from 'vitest';
import { REVIEW_MAX, REVIEW_PER_ROUND, pickReviewSentences, updateReview } from './review';
import type { QuestionResult } from './round';

const res = (id: string, kind: 'first' | 'second' | 'reveal'): QuestionResult => ({
  sentenceId: id,
  wrongTaps: kind === 'first' ? 0 : kind === 'second' ? 1 : 2,
  correct: kind !== 'reveal',
  firstTry: kind === 'first',
});
const wordRes = (id: string): QuestionResult => ({ wordId: id, wrongTaps: 2, correct: false, firstTry: false });
/** s3-000 .. s3-(n-1) */
const ids = (n: number, grade = 3) => Array.from({ length: n }, (_, i) => `s${String(grade)}-${String(i).padStart(3, '0')}`);

describe('updateReview (sentence ids, ADR 0017 14-4)', () => {
  it('adds a sentence whose answer was shown (D8)', () => {
    expect(updateReview(undefined, [res('s1-004', 'reveal')])).toEqual(['s1-004']);
    expect(updateReview(['s1-001'], [res('s1-004', 'reveal')])).toEqual(['s1-001', 's1-004']);
  });

  it('does not add a sentence answered on the second try (D9) or the first try', () => {
    expect(updateReview([], [res('s1-001', 'second'), res('s1-002', 'first')])).toEqual([]);
  });

  it('removes a sentence answered without a reveal, on the first or the second try (D10)', () => {
    expect(updateReview(['s3-001', 's3-002', 's3-003'], [res('s3-001', 'first'), res('s3-003', 'second')])).toEqual(['s3-002']);
  });

  it('never adds a sentence twice and keeps its place; a repeated stored id is kept once', () => {
    expect(updateReview(['s3-001', 's3-002'], [res('s3-001', 'reveal')])).toEqual(['s3-001', 's3-002']);
    expect(updateReview(['s3-001', 's3-001', 's3-002'], [])).toEqual(['s3-001', 's3-002']);
    expect(updateReview([], [res('s3-001', 'reveal'), res('s3-001', 'reveal')])).toEqual(['s3-001']);
  });

  it('leaves sentences that were not in the round alone (another grade, unknown id), and does not change the input', () => {
    const before = ['s5-001', 's6-999'] as const;
    expect(updateReview(before, [])).toEqual(['s5-001', 's6-999']);
    expect(before).toEqual(['s5-001', 's6-999']);
  });

  it('an old list of word ids only is emptied by the first sentence round; only the new sentence id remains', () => {
    expect(updateReview(['dog', 'cat', 'ruler'], [res('s1-003', 'reveal'), res('s1-004', 'first')])).toEqual(['s1-003']);
    expect(updateReview(['dog', 'cat'], [])).toEqual([]);
  });

  it('a mixed list keeps its sentence ids in order and drops the word ids', () => {
    expect(updateReview(['dog', 's2-001', 'cat', 's4-010', 'no-such-word'], [res('s2-005', 'reveal')])).toEqual(['s2-001', 's4-010', 's2-005']);
  });

  it('ignores word results and malformed sentence ids (damaged values)', () => {
    expect(updateReview(['s3-001'], [wordRes('dog'), res('S3-001', 'reveal'), res('s7-001', 'reveal'), res('s3-1', 'reveal'), res('', 'reveal')])).toEqual(['s3-001']);
  });

  it('keeps at most REVIEW_MAX: the oldest are pushed out (boundary 29, 30, 31)', () => {
    expect(REVIEW_MAX).toBe(30);
    expect(updateReview(ids(29), [res('s4-100', 'reveal')])).toEqual([...ids(29), 's4-100']);
    const full = updateReview(ids(30), [res('s4-100', 'reveal')]);
    expect(full).toHaveLength(30);
    expect(full[0]).toBe('s3-001');
    expect(full.at(-1)).toBe('s4-100');
    expect(updateReview(ids(30), [res('s3-005', 'reveal')])).toEqual(ids(30)); // already there: nothing changes
  });

  it('old word ids do not take places: 30 word ids + 1 revealed sentence = 1 entry', () => {
    const words = Array.from({ length: 30 }, (_, i) => `word${String(i)}`);
    expect(updateReview(words, [res('s3-001', 'reveal')])).toEqual(['s3-001']);
  });

  it('a round that adds many sentences cuts to the newest 30', () => {
    const results = ids(6, 5).map((id) => res(id, 'reveal'));
    const out = updateReview(ids(28), results);
    expect(out).toHaveLength(30);
    expect(out.slice(-6)).toEqual(ids(6, 5));
    expect(out[0]).toBe('s3-004');
  });
});

describe('pickReviewSentences', () => {
  const candidates = ['s3-001', 's3-002', 's3-003', 's3-004'].map((id) => ({ id }));

  it('per-round limits: grades 1~2 one, 3~6 two', () => {
    expect(REVIEW_PER_ROUND).toEqual({ 1: 1, 2: 1, 3: 2, 4: 2, 5: 2, 6: 2 });
  });

  it('takes review sentences that are candidates, oldest first, up to max', () => {
    expect(pickReviewSentences(['s3-003', 's3-001', 's3-004'], candidates, 2).map((s) => s.id)).toEqual(['s3-003', 's3-001']);
    expect(pickReviewSentences(['s3-003', 's3-001', 's3-004'], candidates, 5).map((s) => s.id)).toEqual(['s3-003', 's3-001', 's3-004']);
    expect(pickReviewSentences(['s3-003'], candidates, 0)).toEqual([]);
  });

  it('skips ids that are not candidates (another grade, unknown id, old word id) without removing them', () => {
    const review = ['s5-001', 'dog', 's3-002', 's3-999'];
    expect(pickReviewSentences(review, candidates, 2).map((s) => s.id)).toEqual(['s3-002']);
    expect(review).toEqual(['s5-001', 'dog', 's3-002', 's3-999']);
  });

  it('handles no list and a repeated id', () => {
    expect(pickReviewSentences(undefined, candidates, 2)).toEqual([]);
    expect(pickReviewSentences(['s3-001', 's3-001'], candidates, 2).map((s) => s.id)).toEqual(['s3-001']);
  });
});

import { describe, expect, it } from 'vitest';
import { COURSE_REVIEW_MAX } from '../../data/courseSchema';
import type { QuestionResult } from '../game/round';
import { emptyProgress } from '../learning';
import { updateCourseReview } from './courseReview';
import { settleCourseReview, settleUnit } from './settleUnit';
import { roundOutcome } from '../game/round';

const word = (id: string, firstTry: boolean): QuestionResult => ({ wordId: id, correct: true, firstTry, wrongTaps: firstTry ? 0 : 1 });
const sentence = (id: string): QuestionResult => ({ sentenceId: id, correct: false, firstTry: false, wrongTaps: 2 });
const NOON = new Date('2026-12-12T03:00:00Z');

describe('updateCourseReview', () => {
  it('adds missed words once, removes words answered right first try, ignores sentences', () => {
    expect(updateCourseReview(undefined, [word('a', false), word('b', true), sentence('s1')])).toEqual(['a']);
    expect(updateCourseReview(['a', 'b'], [word('a', true), word('c', false), word('c', false)])).toEqual(['b', 'c']);
    expect(updateCourseReview(['a'], [word('a', false)])).toEqual(['a']);
  });
  it('keeps the newest 40 (boundary: 40 stay, the 41st pushes out the oldest)', () => {
    const ids = Array.from({ length: COURSE_REVIEW_MAX }, (_, i) => `w${String(i)}`);
    expect(updateCourseReview(ids, [])).toHaveLength(COURSE_REVIEW_MAX);
    const next = updateCourseReview(ids, [word('new', false)]);
    expect(next).toHaveLength(COURSE_REVIEW_MAX);
    expect(next[0]).toBe('w1');
    expect(next.at(-1)).toBe('new');
  });
  it('drops ids that cannot be stored (bad pattern, too long) and does not change its input', () => {
    const input = Object.freeze(['a']);
    expect(updateCourseReview(input, [word('Bad Id', false), word('x'.repeat(49), false), word('x'.repeat(48), false)])).toEqual(['a', 'x'.repeat(48)]);
  });
});

describe('settleCourseReview', () => {
  const outcome = roundOutcome([word('a', true), word('b', false)]);
  const base = { ...emptyProgress(), courseDone: { 'mid-basic': { 'mb-u1-school': 2 as const } }, courseReview: ['a', 'b'] };
  it('gives stars and updates the review list but never courseDone', () => {
    const after = settleCourseReview(base, outcome, NOON);
    expect(after.stars).toBe(outcome.stars);
    expect(after.courseDone).toBe(base.courseDone);
    expect(after.courseReview).toEqual(['b']);
    expect(after.words['a']?.c).toBe(1);
    expect(after.words['b']?.w).toBe(1);
  });
  it('a unit round also records its missed words, and clears the list to an empty array when all are right', () => {
    const unit = settleUnit(emptyProgress(), 'mid-basic', 'mb-u1-school', roundOutcome([word('a', false)]), NOON);
    expect(unit.courseReview).toEqual(['a']);
    expect(unit.courseDone?.['mid-basic']?.['mb-u1-school']).toBeGreaterThanOrEqual(1);
    const cleared = settleCourseReview({ ...emptyProgress(), courseReview: ['a'] }, roundOutcome([word('a', true)]), NOON);
    expect(cleared.courseReview).toEqual([]);
  });
});

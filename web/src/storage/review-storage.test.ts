import { describe, expect, it } from 'vitest';
import { REVIEW_MAX } from '../lib/game/review';
import { emptyProgress, type Progress } from '../lib/learning';
import { parseProgress, serializeProgress } from './schema';

/** ADR 0013 4절: the optional `review` field. A wrong shape drops only that field, never the record. Version stays 1. */
const base = { v: 1, stars: 3, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-22' } };
const parsed = (extra: Record<string, unknown>) => parseProgress(JSON.stringify({ ...base, ...extra }));

describe('parseProgress: review', () => {
  it('round-trips and the version stays 1', () => {
    const p: Progress = { ...emptyProgress(), review: ['cat', 'dog'] };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
    expect(JSON.parse(serializeProgress(p)) as { v: number }).toMatchObject({ v: 1 });
  });

  it('records without it parse without it', () => {
    const r = parsed({});
    expect(r.ok && 'review' in r.value).toBe(false);
  });

  it.each([
    ['a string', 'cat'],
    ['an object', { cat: 1 }],
    ['a number', 5],
    ['null', null],
  ])('drops only the field when it is %s, keeping stars and stickers', (_, review) => {
    const r = parsed({ review });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect('review' in r.value).toBe(false);
      expect(r.value.stars).toBe(3);
      expect(r.value.stickers).toEqual({ 'first-game': '2026-11-22' });
    }
  });

  it('skips entries that are not strings or are over 64 chars, and empty ones', () => {
    const r = parsed({ review: ['cat', 5, null, '', 'x'.repeat(65), 'x'.repeat(64), { a: 1 }, 'dog'] });
    expect(r.ok && r.value.review).toEqual(['cat', 'x'.repeat(64), 'dog']);
  });

  it('keeps the first of a repeated id', () => {
    const r = parsed({ review: ['a', 'b', 'a', 'c', 'b'] });
    expect(r.ok && r.value.review).toEqual(['a', 'b', 'c']);
  });

  it('keeps only the newest REVIEW_MAX (29, 30, 31 entries)', () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `w${String(i)}`);
    const out = (n: number) => {
      const r = parsed({ review: ids(n) });
      return r.ok ? r.value.review : undefined;
    };
    expect(out(REVIEW_MAX - 1)).toEqual(ids(29));
    expect(out(REVIEW_MAX)).toEqual(ids(30));
    expect(out(REVIEW_MAX + 1)).toEqual(ids(31).slice(1));
  });

  it('keeps ids the word data does not know (never used or shown)', () => {
    const r = parsed({ review: ['not-a-real-word'] });
    expect(r.ok && r.value.review).toEqual(['not-a-real-word']);
  });

  it('an empty list is kept as an empty list', () => {
    const r = parsed({ review: [] });
    expect(r.ok && r.value.review).toEqual([]);
  });
});

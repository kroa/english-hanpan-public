import { describe, expect, it } from 'vitest';
import { PROGRESS_KEEP_DAYS, applyRound, applyTalk, emptyProgress, starsToday, trimDays, type RoundRecord } from './learning';

const NOON = new Date('2026-11-22T03:00:00Z'); // 2026-11-22 KST
const NEXT_DAY = new Date('2026-11-22T15:00:00Z'); // 2026-11-23 00:00 KST
const round = (extra: Partial<RoundRecord> = {}): RoundRecord => ({
  packId: 'g1-animals',
  game: 'listen',
  stars: 2,
  correct: 3,
  total: 5,
  words: [
    { wordId: 'dog', firstTry: true },
    { wordId: 'cat', firstTry: false },
  ],
  ...extra,
});

describe('applyRound', () => {
  it('adds stars, today stat, word stats and the last pack', () => {
    const p = applyRound(emptyProgress(), round(), NOON);
    expect(p.stars).toBe(2);
    expect(p.days).toEqual({
      '2026-11-22': { plays: 1, stars: 2, correct: 3, total: 5, g: { listen: { p: 1, c: 3, t: 5 } } },
    });
    expect(p.words).toEqual({
      dog: { c: 1, w: 0, last: '2026-11-22', first: '2026-11-22' },
      cat: { c: 0, w: 1, last: '2026-11-22', first: '2026-11-22' },
    });
    expect(p.lastPackId).toBe('g1-animals');
    expect(p.attendance).toEqual(emptyProgress().attendance);
  });

  it('accumulates on the same day and starts a new day stat at KST midnight', () => {
    let p = applyRound(emptyProgress(), round(), NOON);
    p = applyRound(p, round({ stars: 3, correct: 5 }), NOON);
    expect(p.stars).toBe(5);
    expect(p.days['2026-11-22']).toEqual({ plays: 2, stars: 5, correct: 8, total: 10, g: { listen: { p: 2, c: 8, t: 10 } } });
    expect(p.words.dog).toEqual({ c: 2, w: 0, last: '2026-11-22', first: '2026-11-22' });
    p = applyRound(p, round({ stars: 1 }), NEXT_DAY);
    expect(p.days['2026-11-23']).toEqual({ plays: 1, stars: 1, correct: 3, total: 5, g: { listen: { p: 1, c: 3, t: 5 } } });
    expect(p.words.cat).toEqual({ c: 0, w: 3, last: '2026-11-23', first: '2026-11-22' });
    expect(starsToday(p, NEXT_DAY)).toBe(1);
    expect(starsToday(p, NOON)).toBe(5);
  });

  it('records each game apart on the same day', () => {
    let p = applyRound(emptyProgress(), round(), NOON);
    p = applyRound(p, round({ game: 'spelling', correct: 1, total: 4 }), NOON);
    expect(p.days['2026-11-22']?.g).toEqual({ listen: { p: 1, c: 3, t: 5 }, spelling: { p: 1, c: 1, t: 4 } });
    expect(p.days['2026-11-22']?.plays).toBe(2);
  });

  it('adds `g` to a day recorded before it existed, and keeps `first` off words recorded before it existed', () => {
    const old = {
      ...emptyProgress(),
      words: { dog: { c: 1, w: 0, last: '2026-11-20' } },
      days: { '2026-11-22': { plays: 1, stars: 1, correct: 2, total: 5 } },
    };
    const p = applyRound(old, round(), NOON);
    expect(p.words.dog).toEqual({ c: 2, w: 0, last: '2026-11-22' });
    expect(p.words.dog && 'first' in p.words.dog).toBe(false);
    expect(p.days['2026-11-22']).toEqual({ plays: 2, stars: 3, correct: 5, total: 10, g: { listen: { p: 1, c: 3, t: 5 } } });
  });

  it('does not mutate the input', () => {
    const start = emptyProgress();
    applyRound(start, round(), NOON);
    expect(start).toEqual(emptyProgress());
  });

  it('rejects invalid stars', () => {
    expect(() => applyRound(emptyProgress(), round({ stars: -1 }), NOON)).toThrow(RangeError);
  });
});

describe('trimDays', () => {
  it(`keeps the most recent ${PROGRESS_KEEP_DAYS} days`, () => {
    const days = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => {
        const d = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
        return [d, { plays: 1, stars: 1, correct: 1, total: 1 }];
      }),
    );
    const kept = Object.keys(trimDays(days));
    expect(kept).toHaveLength(56);
    expect(kept[0]).toBe('2026-01-05');
    expect(kept.at(-1)).toBe('2026-03-01');
    expect(Object.keys(trimDays(days, 2))).toEqual(['2026-02-28', '2026-03-01']);
  });
});

describe('applyTalk (ADR 0010 5절)', () => {
  it('adds stars and records scene, best stars and day only', () => {
    const p = applyTalk(emptyProgress(), { sceneId: 'g3-hello', stars: 2 }, NOON);
    expect(p.stars).toBe(2);
    expect(p.talks).toEqual({ 'g3-hello': { best: 2, last: '2026-11-22' } });
    // not a play: no day stat, word stats or "오늘의 한 판" change
    expect(p.days).toEqual({});
    expect(p.words).toEqual({});
    expect(p.lastPackId).toBeUndefined();
  });

  it('keeps the best stars and moves the day forward', () => {
    const first = applyTalk(emptyProgress(), { sceneId: 'g3-hello', stars: 3 }, NOON);
    const second = applyTalk(first, { sceneId: 'g3-hello', stars: 1 }, NEXT_DAY);
    expect(second.talks).toEqual({ 'g3-hello': { best: 3, last: '2026-11-23' } });
    expect(second.stars).toBe(4);
  });

  it('leaves the rest of the progress alone', () => {
    const played = applyRound(emptyProgress(), round(), NOON);
    const p = applyTalk(played, { sceneId: 'g3-hello', stars: 1 }, NOON);
    expect({ ...p, stars: played.stars, talks: undefined }).toEqual({ ...played, talks: undefined });
  });
});

import { describe, expect, it } from 'vitest';
import { PROGRESS_KEEP_DAYS, applyRound, emptyProgress, type DayStat, type Progress } from '../learning';
import { REPORT_WORD_SAMPLE, buildWeeklyReport } from './weekly';

// 2026-12-02 is a Wednesday; its week is 11-30 (Mon) .. 12-06 (Sun), last week 11-23 .. 11-29.
const WED = new Date('2026-12-02T03:00:00Z');
const day = (plays: number, correct: number, total: number, stars = 0, g?: DayStat['g']): DayStat => ({
  plays,
  stars,
  correct,
  total,
  ...(g ? { g } : {}),
});
const withDays = (days: Record<string, DayStat>, extra: Partial<Progress> = {}): Progress => ({ ...emptyProgress(), days, ...extra });

describe('buildWeeklyReport', () => {
  it('is empty with no record at all', () => {
    const r = buildWeeklyReport(emptyProgress(), WED);
    expect(r).toMatchObject({
      weekStart: '2026-11-30',
      learnedDays: 0,
      plays: 0,
      empty: true,
      accuracy: null,
      lastWeekAccuracy: null,
      accuracyChange: null,
      newWordCount: 0,
      newWordIds: [],
      games: [],
      stars: 0,
      stickers: 0,
      streak: 0,
    });
  });

  it('sums learned days, plays, accuracy and stars of this week only', () => {
    const r = buildWeeklyReport(
      withDays({ '2026-11-30': day(2, 6, 10, 5), '2026-12-02': day(1, 4, 5, 3), '2026-11-29': day(9, 1, 100, 50) }),
      WED,
    );
    expect(r).toMatchObject({ learnedDays: 2, plays: 3, stars: 8, empty: false });
    expect(r.accuracy).toBeCloseTo(10 / 15);
  });

  it('week boundary: Sunday 23:59 KST is last week, Monday 00:00 KST starts a new week', () => {
    const p = withDays({ '2026-12-06': day(1, 5, 5, 2) });
    const sunday = buildWeeklyReport(p, new Date('2026-12-06T14:59:59Z'));
    expect(sunday).toMatchObject({ weekStart: '2026-11-30', plays: 1, empty: false });
    const monday = buildWeeklyReport(p, new Date('2026-12-06T15:00:00Z'));
    expect(monday).toMatchObject({ weekStart: '2026-12-07', plays: 0, empty: true, lastWeekAccuracy: 1 });
  });

  it('last week with 0 rounds gives no comparison', () => {
    const r = buildWeeklyReport(withDays({ '2026-12-01': day(1, 3, 5) }), WED);
    expect(r.lastWeekAccuracy).toBeNull();
    expect(r.accuracyChange).toBeNull();
  });

  it('compares with last week (Monday to Sunday, 11-23..11-29)', () => {
    const r = buildWeeklyReport(
      withDays({ '2026-11-23': day(1, 2, 10), '2026-11-29': day(1, 2, 10), '2026-11-22': day(1, 10, 10), '2026-12-01': day(1, 8, 10) }),
      WED,
    );
    expect(r.lastWeekAccuracy).toBeCloseTo(0.2);
    expect(r.accuracy).toBeCloseTo(0.8);
    expect(r.accuracyChange).toBeCloseTo(0.6);
  });

  it('no comparison when this week has no question yet', () => {
    const r = buildWeeklyReport(withDays({ '2026-11-25': day(1, 4, 5) }), WED);
    expect(r.accuracy).toBeNull();
    expect(r.lastWeekAccuracy).toBeCloseTo(0.8);
    expect(r.accuracyChange).toBeNull();
  });

  it('records from before `g`/`first` existed still give totals and just no per-game rows or new words', () => {
    const r = buildWeeklyReport(
      withDays({ '2026-12-01': day(2, 7, 10, 4) }, { words: { dog: { c: 1, w: 0, last: '2026-12-01' } } }),
      WED,
    );
    expect(r).toMatchObject({ plays: 2, learnedDays: 1, newWordCount: 0, newWordIds: [] });
    expect(r.games).toEqual([]);
    expect(r.accuracy).toBeCloseTo(0.7);
  });

  it('per-game table only sums days that carry `g`, in game order', () => {
    const r = buildWeeklyReport(
      withDays({
        '2026-11-30': day(3, 8, 15, 0, { spelling: { p: 1, c: 2, t: 5 }, listen: { p: 2, c: 6, t: 10 } }),
        '2026-12-01': day(2, 5, 10), // before g: no per-game contribution
        '2026-12-02': day(1, 4, 5, 0, { listen: { p: 1, c: 4, t: 5 } }),
      }),
      WED,
    );
    expect(r.games).toEqual([
      { game: 'listen', plays: 3, correct: 10, total: 15, accuracy: 10 / 15 },
      { game: 'spelling', plays: 1, correct: 2, total: 5, accuracy: 0.4 },
    ]);
    expect(r.plays).toBe(6);
  });

  it('counts words first seen this week only: limit 5, newest first, ties by id', () => {
    const w = (first?: string) => ({ c: 1, w: 0, last: '2026-12-02', ...(first ? { first } : {}) });
    const words = {
      old: w('2026-11-29'), // Sunday before: not new
      none: w(), // no `first`: never new
      b: w('2026-11-30'),
      a: w('2026-11-30'),
      c: w('2026-12-01'),
      d: w('2026-12-02'),
      e: w('2026-12-02'),
      f: w('2026-12-06'),
    };
    const r = buildWeeklyReport(withDays({ '2026-12-02': day(1, 1, 1) }, { words }), WED);
    expect(r.newWordCount).toBe(6);
    expect(r.newWordIds).toHaveLength(REPORT_WORD_SAMPLE);
    expect(r.newWordIds).toEqual(['f', 'd', 'e', 'c', 'a']);
  });

  it('counts stickers earned this week, not older ones', () => {
    const r = buildWeeklyReport(
      withDays({}, { stickers: { 's-old': '2026-11-29', 's-mon': '2026-11-30', 's-wed': '2026-12-02' } }),
      WED,
    );
    expect(r.stickers).toBe(2);
  });

  it('shows the streak only while it is alive (yesterday or today)', () => {
    const alive = withDays({}, { attendance: { lastDay: '2026-12-01', streak: 4, best: 6 } });
    expect(buildWeeklyReport(alive, WED).streak).toBe(4);
    const broken = withDays({}, { attendance: { lastDay: '2026-11-30', streak: 4, best: 6 } });
    expect(buildWeeklyReport(broken, WED).streak).toBe(0);
  });

  it('56-day keep: the report still reads last week at the edge, and the trimmed day is gone', () => {
    let p = emptyProgress();
    for (let i = PROGRESS_KEEP_DAYS; i >= 0; i -= 1) {
      const at = new Date(WED.getTime() - i * 86_400_000);
      p = applyRound(p, { packId: 'p', game: 'listen', stars: 1, correct: 2, total: 4, words: [] }, at);
    }
    // 57 days of rounds, the oldest one is trimmed.
    expect(Object.keys(p.days)).toHaveLength(PROGRESS_KEEP_DAYS);
    expect(p.days['2026-10-07']).toBeUndefined();
    expect(p.days['2026-10-08']).toBeDefined();
    const r = buildWeeklyReport(p, WED);
    expect(r.learnedDays).toBe(3); // Mon, Tue, Wed
    expect(r.lastWeekAccuracy).toBe(0.5);
    expect(r.games[0]).toMatchObject({ game: 'listen', plays: 3 });
  });

  it('applyRound feeds the report end to end (first word day, per-game counts)', () => {
    const second = new Date('2026-12-03T03:00:00Z');
    let p = applyRound(
      emptyProgress(),
      { packId: 'p', game: 'spelling', stars: 2, correct: 3, total: 5, words: [{ wordId: 'dog', firstTry: true }] },
      WED,
    );
    p = applyRound(
      p,
      { packId: 'p', game: 'spelling', stars: 1, correct: 1, total: 5, words: [{ wordId: 'dog', firstTry: false }] },
      second,
    );
    const r = buildWeeklyReport(p, second);
    expect(p.words.dog?.first).toBe('2026-12-02'); // kept on the second round
    expect(r.newWordIds).toEqual(['dog']);
    expect(r.games).toEqual([{ game: 'spelling', plays: 2, correct: 4, total: 10, accuracy: 0.4 }]);
  });
});

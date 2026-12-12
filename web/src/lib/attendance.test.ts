import { describe, expect, it } from 'vitest';
import { applyAttendance, attendedToday, currentStreak } from './attendance';
import type { Attendance } from './learning';

const at = (iso: string) => new Date(iso);
const att = (lastDay: string | null, streak: number, best: number): Attendance => ({ lastDay, streak, best });

describe('applyAttendance', () => {
  it('first attendance starts at 1 / best 1', () => {
    expect(applyAttendance(att(null, 0, 0), at('2026-11-23T03:00:00Z'))).toEqual(att('2026-11-23', 1, 1));
  });

  it('same day many times (00:00 and 23:59 KST) changes nothing', () => {
    const first = applyAttendance(att(null, 0, 0), at('2026-11-22T15:00:00Z')); // 00:00 KST 11-23
    expect(first.lastDay).toBe('2026-11-23');
    const late = applyAttendance(first, at('2026-11-23T14:59:59Z')); // 23:59:59 KST
    expect(late).toBe(first);
    expect(applyAttendance(late, at('2026-11-23T05:00:00Z'))).toEqual(att('2026-11-23', 1, 1));
  });

  it('23:59 KST then 00:00 KST next day is 2 days', () => {
    const a = applyAttendance(att(null, 0, 0), at('2026-11-22T14:59:00Z')); // 23:59 KST 11-22
    expect(a.lastDay).toBe('2026-11-22');
    expect(applyAttendance(a, at('2026-11-22T15:00:00Z'))).toEqual(att('2026-11-23', 2, 2));
  });

  it('UTC date differs from KST date: 2026-11-22T20:00Z is already 11-23 KST', () => {
    const a = applyAttendance(att('2026-11-22', 1, 1), at('2026-11-22T20:00:00Z'));
    expect(a).toEqual(att('2026-11-23', 2, 2));
    // Same UTC date, still previous KST day: no change.
    expect(applyAttendance(att('2026-11-22', 1, 1), at('2026-11-22T14:00:00Z'))).toEqual(att('2026-11-22', 1, 1));
  });

  it('skipping one day resets streak to 1 and keeps best', () => {
    expect(applyAttendance(att('2026-11-20', 5, 5), at('2026-11-22T03:00:00Z'))).toEqual(att('2026-11-22', 1, 5));
  });

  it('long gap resets too; best can still be higher than streak later', () => {
    const r = applyAttendance(att('2026-01-01', 9, 9), at('2026-11-22T03:00:00Z'));
    expect(r).toEqual(att('2026-11-22', 1, 9));
    expect(applyAttendance(r, at('2026-11-23T03:00:00Z'))).toEqual(att('2026-11-23', 2, 9));
  });

  it('best rises only when streak passes it', () => {
    expect(applyAttendance(att('2026-11-22', 4, 5), at('2026-11-23T01:00:00Z'))).toEqual(att('2026-11-23', 5, 5));
    expect(applyAttendance(att('2026-11-23', 5, 5), at('2026-11-24T01:00:00Z'))).toEqual(att('2026-11-24', 6, 6));
  });

  it('clock moved back: unchanged, streak and best never lowered', () => {
    const before = att('2026-11-23', 4, 6);
    expect(applyAttendance(before, at('2026-11-10T03:00:00Z'))).toBe(before);
  });

  it('month end, year end and leap day', () => {
    expect(applyAttendance(att('2026-11-30', 1, 1), at('2026-11-30T15:00:00Z'))).toEqual(att('2026-12-01', 2, 2));
    expect(applyAttendance(att('2026-12-31', 3, 3), at('2026-12-31T15:00:00Z'))).toEqual(att('2027-01-01', 4, 4));
    expect(applyAttendance(att('2028-02-28', 1, 1), at('2028-02-28T15:00:00Z'))).toEqual(att('2028-02-29', 2, 2));
    expect(applyAttendance(att('2028-02-29', 2, 2), at('2028-02-29T15:00:00Z'))).toEqual(att('2028-03-01', 3, 3));
    // Non-leap year: Feb 28 -> Mar 1 is consecutive; Feb 27 -> Mar 1 is a gap.
    expect(applyAttendance(att('2027-02-28', 1, 1), at('2027-02-28T15:00:00Z'))).toEqual(att('2027-03-01', 2, 2));
    expect(applyAttendance(att('2027-02-27', 1, 1), at('2027-02-28T15:00:00Z'))).toEqual(att('2027-03-01', 1, 1));
  });

  it('does not mutate its input', () => {
    const before = Object.freeze(att('2026-11-22', 1, 1));
    expect(() => applyAttendance(before, at('2026-11-23T03:00:00Z'))).not.toThrow();
  });

  it('rejects an invalid date', () => {
    expect(() => applyAttendance(att(null, 0, 0), new Date(NaN))).toThrow(RangeError);
  });
});

describe('currentStreak / attendedToday', () => {
  const a = att('2026-11-22', 3, 5);
  it('keeps the streak on the day of and the day after', () => {
    expect(currentStreak(a, at('2026-11-22T03:00:00Z'))).toBe(3);
    expect(currentStreak(a, at('2026-11-23T03:00:00Z'))).toBe(3);
  });
  it('shows 0 two or more days later, boundary at KST midnight', () => {
    expect(currentStreak(a, at('2026-11-23T14:59:59Z'))).toBe(3); // 23:59:59 KST 11-23
    expect(currentStreak(a, at('2026-11-23T15:00:00Z'))).toBe(0); // 00:00 KST 11-24
  });
  it('never started is 0; clock moved back keeps the stored streak', () => {
    expect(currentStreak(att(null, 0, 0), at('2026-11-23T03:00:00Z'))).toBe(0);
    expect(currentStreak(a, at('2026-11-01T03:00:00Z'))).toBe(3);
  });
  it('attendedToday follows the KST day', () => {
    expect(attendedToday(a, at('2026-11-22T14:59:59Z'))).toBe(true);
    expect(attendedToday(a, at('2026-11-22T15:00:00Z'))).toBe(false);
    expect(attendedToday(att(null, 0, 0), at('2026-11-22T03:00:00Z'))).toBe(false);
  });
});

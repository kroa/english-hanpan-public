import { describe, expect, it } from 'vitest';
import { addDays, isDayKey, kstDay, weekStart } from './time';

describe('weekStart / addDays (KST week = Monday..Sunday)', () => {
  it.each([
    ['2026-11-30', '2026-11-30'], // Monday
    ['2026-12-02', '2026-11-30'], // Wednesday
    ['2026-12-06', '2026-11-30'], // Sunday
    ['2026-12-07', '2026-12-07'], // next Monday
    ['2027-01-01', '2026-12-28'], // across the year
    ['2028-03-01', '2028-02-28'], // across a leap day
  ])('weekStart(%s) = %s', (day, monday) => {
    expect(weekStart(day)).toBe(monday);
  });

  it('flips exactly at KST midnight between Sunday and Monday', () => {
    expect(weekStart(kstDay(new Date('2026-12-06T14:59:59Z')))).toBe('2026-11-30');
    expect(weekStart(kstDay(new Date('2026-12-06T15:00:00Z')))).toBe('2026-12-07');
  });

  it('addDays moves across month ends and rejects bad keys', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(() => addDays('nope', 1)).toThrow(RangeError);
    expect(() => weekStart('2026-02-30')).toThrow(RangeError);
  });
});

describe('kstDay', () => {
  it('switches day exactly at KST midnight (UTC 14:59:59 / 15:00:00)', () => {
    expect(kstDay(new Date('2026-11-21T14:59:59.999Z'))).toBe('2026-11-21');
    expect(kstDay(new Date('2026-11-21T14:59:59Z'))).toBe('2026-11-21');
    expect(kstDay(new Date('2026-11-21T15:00:00Z'))).toBe('2026-11-22');
  });

  it('is ahead of the UTC date in the KST morning', () => {
    expect(kstDay(new Date('2026-11-21T23:30:00Z'))).toBe('2026-11-22');
    expect(kstDay(new Date('2026-11-22T00:00:00Z'))).toBe('2026-11-22');
  });

  it('handles year and leap-day boundaries', () => {
    expect(kstDay(new Date('2026-12-31T14:59:59Z'))).toBe('2026-12-31');
    expect(kstDay(new Date('2026-12-31T15:00:00Z'))).toBe('2027-01-01');
    expect(kstDay(new Date('2028-02-28T15:00:00Z'))).toBe('2028-02-29');
  });

  it('does not depend on the machine time zone offset of the Date', () => {
    expect(kstDay(new Date('2026-11-22T00:00:00+09:00'))).toBe('2026-11-22');
    expect(kstDay(new Date('2026-11-21T23:59:59+09:00'))).toBe('2026-11-21');
  });

  it('rejects an invalid date', () => {
    expect(() => kstDay(new Date('nope'))).toThrow(RangeError);
  });
});

describe('isDayKey', () => {
  it.each(['2026-11-22', '2028-02-29'])('accepts %s', (v) => {
    expect(isDayKey(v)).toBe(true);
  });
  it.each(['', '2026-2-1', '2026-02-30', '2027-02-29', '2026-11-22T00:00', 20261122, null])('rejects %s', (v) => {
    expect(isDayKey(v)).toBe(false);
  });
});

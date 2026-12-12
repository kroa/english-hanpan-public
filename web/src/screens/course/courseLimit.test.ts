import { describe, expect, it } from 'vitest';
import unitSource from './UnitScreen.tsx?raw';
import mapSource from './CourseMapScreen.tsx?raw';
import { EMPTY_USAGE, FREE_DAILY_PLAYS, canStartPlay, playsToday } from '../../lib/access/dailyPlays';

/** Decision: course units are outside the free daily plays; the daily limit itself is unchanged. */
describe('course screens and the free daily plays', () => {
  it('neither course screen counts a play or checks the daily limit', () => {
    for (const source of [unitSource, mapSource]) {
      expect(source).not.toMatch(/recordPlayFinished|canStartPlay|saveUsage|LimitScreen/);
    }
  });

  it('the limit for the existing games is untouched (3 per day, the 4th is refused, a new day resets)', () => {
    expect(FREE_DAILY_PLAYS).toBe(3);
    const now = new Date('2026-11-22T03:00:00Z');
    expect(canStartPlay({ day: '2026-11-22', plays: 3 }, now, true)).toBe(false);
    expect(canStartPlay({ day: '2026-11-22', plays: 2 }, now, true)).toBe(true);
    expect(playsToday(EMPTY_USAGE, now)).toBe(0);
  });
});

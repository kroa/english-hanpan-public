import { describe, expect, it } from 'vitest';
import {
  EMPTY_USAGE,
  FREE_DAILY_PLAYS,
  canStartPlay,
  isLastPlayToday,
  playsLeftToday,
  playsToday,
  recordPlayFinished,
  type Usage,
} from './dailyPlays';

const NOON = new Date('2026-11-22T03:00:00Z'); // 2026-11-22 12:00 KST
const LAST_SECOND = new Date('2026-11-22T14:59:59Z'); // 2026-11-22 23:59:59 KST
const MIDNIGHT = new Date('2026-11-22T15:00:00Z'); // 2026-11-23 00:00:00 KST
const today = (plays: number): Usage => ({ day: '2026-11-22', plays });

const ON = true;

describe('daily free plays', () => {
  it('limit is 3', () => {
    expect(FREE_DAILY_PLAYS).toBe(3);
  });

  it.each([
    [0, true, 3],
    [1, true, 2],
    [2, true, 1],
    [3, false, 0],
    [4, false, 0],
  ])('%i finished today -> can start %s, %i left', (plays, allowed, left) => {
    expect(canStartPlay(today(plays), NOON, ON)).toBe(allowed);
    expect(playsLeftToday(today(plays), NOON, ON)).toBe(left);
  });

  it('first run (no usage yet) can start with 3 left', () => {
    expect(playsToday(EMPTY_USAGE, NOON)).toBe(0);
    expect(canStartPlay(EMPTY_USAGE, NOON, ON)).toBe(true);
    expect(playsLeftToday(EMPTY_USAGE, NOON, ON)).toBe(3);
  });

  it('keeps the count until 23:59:59 KST and resets at 00:00:00 KST', () => {
    expect(canStartPlay(today(3), LAST_SECOND, ON)).toBe(false);
    expect(playsLeftToday(today(3), LAST_SECOND, ON)).toBe(0);
    expect(canStartPlay(today(3), MIDNIGHT, ON)).toBe(true);
    expect(playsLeftToday(today(3), MIDNIGHT, ON)).toBe(3);
    expect(playsToday(today(3), MIDNIGHT)).toBe(0);
  });

  it('a stale day from long ago counts as 0', () => {
    expect(playsToday({ day: '2025-01-01', plays: 3 }, NOON)).toBe(0);
  });

  it('records finished rounds and resets to 1 on a new day', () => {
    let usage = EMPTY_USAGE;
    usage = recordPlayFinished(usage, NOON);
    expect(usage).toEqual({ day: '2026-11-22', plays: 1 });
    usage = recordPlayFinished(usage, LAST_SECOND);
    expect(usage).toEqual({ day: '2026-11-22', plays: 2 });
    usage = recordPlayFinished(usage, MIDNIGHT);
    expect(usage).toEqual({ day: '2026-11-23', plays: 1 });
  });

  it('the 4th start is refused only after 3 finished rounds; a quit round (never recorded) does not count', () => {
    let usage = recordPlayFinished(recordPlayFinished(EMPTY_USAGE, NOON), NOON);
    // third round started, quit: nothing is recorded
    expect(canStartPlay(usage, NOON, ON)).toBe(true);
    expect(playsLeftToday(usage, NOON, ON)).toBe(1);
    usage = recordPlayFinished(usage, NOON);
    expect(isLastPlayToday(usage, NOON, ON)).toBe(true);
    expect(canStartPlay(usage, NOON, ON)).toBe(false);
  });

  it('isLastPlayToday is false before the 3rd finished round and on the next day', () => {
    expect(isLastPlayToday(today(2), NOON, ON)).toBe(false);
    expect(isLastPlayToday(today(3), NOON, ON)).toBe(true);
    expect(isLastPlayToday(today(3), MIDNIGHT, ON)).toBe(false);
  });

  it('per profile: one child finishing 3 rounds does not touch another usage value', () => {
    const a = recordPlayFinished(recordPlayFinished(recordPlayFinished(EMPTY_USAGE, NOON), NOON), NOON);
    const b = EMPTY_USAGE;
    expect(canStartPlay(a, NOON, ON)).toBe(false);
    expect(canStartPlay(b, NOON, ON)).toBe(true);
  });
});

describe('limits off (test period)', () => {
  it.each([0, 2, 3, 4, 10])('with %i plays today a round can always start and nothing is last', (plays) => {
    expect(canStartPlay(today(plays), NOON, false)).toBe(true);
    expect(isLastPlayToday(today(plays), NOON, false)).toBe(false);
    expect(playsLeftToday(today(plays), NOON, false)).toBe(FREE_DAILY_PLAYS);
  });

  it('3rd and 4th round: the 4th is allowed, and plays are still counted', () => {
    const third = recordPlayFinished(recordPlayFinished(recordPlayFinished(EMPTY_USAGE, NOON), NOON), NOON);
    expect(third.plays).toBe(3);
    expect(canStartPlay(third, NOON, false)).toBe(true);
    expect(recordPlayFinished(third, NOON).plays).toBe(4);
  });
});

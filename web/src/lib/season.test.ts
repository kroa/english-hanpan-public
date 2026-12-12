/** Unit tests for season study-day counting, boundaries, and winter decor unlocks (ADR 0016 2-2절, V2-1..V2-6). */
import { describe, expect, it } from 'vitest';
import type { DecorDef } from '../data/decorSchema';
import type { SeasonDef } from '../data/seasonSchema';
import { grantDecor } from './decor';
import { roundOutcome } from './game/round';
import { emptyProgress, type Progress } from './learning';
import { SEASON_DAYS_MAX, countSeasonDay, isSeasonShown, nextSeasonGift, seasonDaysOf } from './season';
import { settleRound } from './settleRound';
import { createRoundResults } from './treasureFixtures';

const TEST_SEASON: SeasonDef = { id: 'winter-2026', start: '2026-12-15', showUntil: '2027-02-28' };
const SEASONS = [TEST_SEASON];
const HINT = { '1-2': '공부한 날이 쌓이면 받아요', '3-4': '공부한 날이 쌓이면 받아요', '5-6': '공부한 날이 쌓이면 받을 수 있어요' } as const;
const MINI_CATALOG: readonly DecorDef[] = [
  { id: 'head-santa', kind: 'head', order: 7, art: { type: 'svg' }, name: '산타 모자', hint: HINT, source: { by: 'season', seasonId: 'winter-2026', days: 1 } },
  { id: 'bg-snow', kind: 'bg', order: 6, art: { type: 'svg' }, name: '눈 내리는 밤', hint: HINT, source: { by: 'season', seasonId: 'winter-2026', days: 2 } },
  { id: 'wall-wreath', kind: 'wall', order: 4, art: { type: 'svg' }, name: '겨울 리스', hint: HINT, source: { by: 'season', seasonId: 'winter-2026', days: 20 } },
];

describe('countSeasonDay', () => {
  it('does not count before start (UTC 14:59:59 = KST 23:59:59 previous day) and counts at UTC 15:00:00 (KST 00:00)', () => {
    const p0 = emptyProgress();
    const before = new Date('2026-12-14T14:59:59Z'); // KST 2026-12-14 23:59:59
    expect(countSeasonDay(p0, SEASONS, before)).toBe(p0);
    expect(seasonDaysOf(p0, 'winter-2026')).toBe(0);

    const start = new Date('2026-12-14T15:00:00Z'); // KST 2026-12-15 00:00:00
    const p1 = countSeasonDay(p0, SEASONS, start);
    expect(seasonDaysOf(p1, 'winter-2026')).toBe(1);
    expect(p1.seasonDays?.['winter-2026']).toEqual({ days: 1, last: '2026-12-15' });
  });

  it('counts 3 rounds on the same KST day as 1 day and returns the same object', () => {
    const p1 = countSeasonDay(emptyProgress(), SEASONS, new Date('2026-12-15T01:00:00Z'));
    const p2 = countSeasonDay(p1, SEASONS, new Date('2026-12-15T08:00:00Z'));
    const p3 = countSeasonDay(p2, SEASONS, new Date('2026-12-15T14:59:59Z'));
    expect(p2).toBe(p1);
    expect(p3).toBe(p1);
    expect(seasonDaysOf(p3, 'winter-2026')).toBe(1);
  });

  it('does not decrease or reset when skipping days (not a streak)', () => {
    const d1 = countSeasonDay(emptyProgress(), SEASONS, new Date('2026-12-15T03:00:00Z'));
    const d2 = countSeasonDay(d1, SEASONS, new Date('2026-12-17T03:00:00Z'));
    expect(seasonDaysOf(d2, 'winter-2026')).toBe(2);
  });

  it('continues counting after showUntil (representative decision 2026-12-05)', () => {
    const p0: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: 19, last: '2027-02-28' } } };
    const afterEnd = countSeasonDay(p0, SEASONS, new Date('2027-03-01T03:00:00Z'));
    expect(seasonDaysOf(afterEnd, 'winter-2026')).toBe(20);
  });

  it('does not increment when stored last date is in the future', () => {
    const p0: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: 5, last: '2026-12-20' } } };
    const p1 = countSeasonDay(p0, SEASONS, new Date('2026-12-18T03:00:00Z'));
    expect(p1).toBe(p0);
    expect(seasonDaysOf(p1, 'winter-2026')).toBe(5);
  });

  it('caps days at SEASON_DAYS_MAX (999)', () => {
    const p0: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: SEASON_DAYS_MAX, last: '2027-01-01' } } };
    const p1 = countSeasonDay(p0, SEASONS, new Date('2027-01-02T03:00:00Z'));
    expect(seasonDaysOf(p1, 'winter-2026')).toBe(SEASON_DAYS_MAX);
  });
});

describe('isSeasonShown & nextSeasonGift', () => {
  it('shows only from start through showUntil inclusive (KST)', () => {
    expect(isSeasonShown(TEST_SEASON, new Date('2026-12-14T14:59:59Z'))).toBe(false);
    expect(isSeasonShown(TEST_SEASON, new Date('2026-12-14T15:00:00Z'))).toBe(true);
    expect(isSeasonShown(TEST_SEASON, new Date('2027-02-28T14:59:59Z'))).toBe(true);
    expect(isSeasonShown(TEST_SEASON, new Date('2027-02-28T15:00:00Z'))).toBe(false);
  });

  it('returns the next unowned season item and daysLeft, or null when all are owned', () => {
    const p0 = emptyProgress();
    const first = nextSeasonGift(p0, 'winter-2026', MINI_CATALOG);
    expect(first?.item.id).toBe('head-santa');
    expect(first?.daysLeft).toBe(1);

    const allOwned = Object.fromEntries(MINI_CATALOG.map((d) => [d.id, '2026-12-20']));
    expect(nextSeasonGift({ ...p0, items: allOwned }, 'winter-2026', MINI_CATALOG)).toBeNull();
  });
});

describe('season unlock boundaries & settleRound integration', () => {
  it('unlocks at required days and not at days - 1, without duplicates', () => {
    const below: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: 19, last: '2026-12-20' } } };
    const at: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: 20, last: '2026-12-20' } } };
    expect(grantDecor(below, '3-4', MINI_CATALOG, new Date('2026-12-21T03:00:00Z')).granted.map((d) => d.id)).not.toContain('wall-wreath');
    const firstGrant = grantDecor(at, '3-4', MINI_CATALOG, new Date('2026-12-21T03:00:00Z'));
    expect(firstGrant.granted.map((d) => d.id)).toContain('wall-wreath');
    expect(grantDecor(firstGrant.progress, '3-4', MINI_CATALOG, new Date('2026-12-21T03:00:00Z')).granted).toEqual([]);
  });

  it('settleRound counts season day and grants winter item even after showUntil', () => {
    const before: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: 19, last: '2027-02-28' } } };
    const { progress, rewards } = settleRound({
      progress: before,
      outcome: roundOutcome(createRoundResults([true, false, false, false, false])),
      packId: 'g2-food',
      game: 'listen',
      catalog: [],
      band: '3-4',
      decor: MINI_CATALOG,
      seasons: SEASONS,
      now: new Date('2027-03-01T03:00:00Z'),
    });
    expect(seasonDaysOf(progress, 'winter-2026')).toBe(20);
    expect(rewards.items.map((d) => d.id)).toContain('wall-wreath');
  });
});

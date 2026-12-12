/** Checks seasons.json integrity and its link with decorItems.json (ADR 0016 2-3절). */
import { describe, expect, it } from 'vitest';
import { grantDecor } from '../lib/decor';
import { emptyProgress, type Progress } from '../lib/learning';
import { isDayKey } from '../lib/time';
import { isWearSlot } from './decorSchema';
import { DECOR_CATALOG } from './decorSource';
import { SEASON_ID_PATTERN } from './seasonSchema';
import { SEASONS } from './seasonSource';

describe('seasons.json', () => {
  it('has unique valid season ids and valid date ranges (start <= showUntil)', () => {
    expect(SEASONS.length).toBeGreaterThanOrEqual(1);
    const ids = SEASONS.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const s of SEASONS) {
      expect(s.id).toMatch(SEASON_ID_PATTERN);
      expect(isDayKey(s.start)).toBe(true);
      expect(isDayKey(s.showUntil)).toBe(true);
      expect(s.start <= s.showUntil).toBe(true);
    }
  });

  it('defines winter-2026 with start 2026-12-06 and showUntil 2027-02-28', () => {
    const winter = SEASONS.find((s) => s.id === 'winter-2026');
    expect(winter).toEqual({ id: 'winter-2026', start: '2026-12-06', showUntil: '2027-02-28' });
  });

  it('links every season item to an existing season and has 8 strictly-rising winter items', () => {
    const seasonIds = new Set(SEASONS.map((s) => s.id));
    const seasonItems = DECOR_CATALOG.flatMap((d) => (d.source.by === 'season' ? [{ def: d, src: d.source }] : []));
    for (const { src } of seasonItems) expect(seasonIds.has(src.seasonId)).toBe(true);

    const winter = seasonItems.filter((x) => x.src.seasonId === 'winter-2026').sort((a, b) => a.src.days - b.src.days);
    expect(winter).toHaveLength(8);
    expect(winter.filter((x) => isWearSlot(x.def.kind))).toHaveLength(4);
    expect(winter.filter((x) => !isWearSlot(x.def.kind))).toHaveLength(4);
    expect(winter.map((x) => x.src.days)).toEqual([1, 2, 4, 6, 9, 12, 16, 20]);
  });

  it.each([
    [1, 'head-santa'],
    [2, 'bg-snow'],
    [4, 'neck-winter'],
    [6, 'floor-snowman'],
    [9, 'hand-candy'],
    [12, 'furn-tree'],
    [16, 'face-snow'],
    [20, 'wall-wreath'],
  ] as const)('grants real winter item %s at day %i and not at day %i - 1', (days, id) => {
    const below: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: days - 1, last: '2026-12-20' } } };
    const at: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days, last: '2026-12-20' } } };
    expect(grantDecor(below, '3-4', DECOR_CATALOG, new Date('2026-12-21T03:00:00Z')).granted.map((d) => d.id)).not.toContain(id);
    expect(grantDecor(at, '3-4', DECOR_CATALOG, new Date('2026-12-21T03:00:00Z')).granted.map((d) => d.id)).toContain(id);
  });
});

import { describe, expect, it } from 'vitest';
import { AGE_BANDS, isElementary } from '../../lib/ageBand';
import { ALL_COMPANION_ITEMS, ALL_COMPANION_LINES } from './companionSource';
import { LINE_TRIGGERS } from './companionSchema';
import { starsAtLevel } from '../../lib/level';
import type { Progress } from '../../lib/learning';
import { kstDay } from '../../lib/time';
import { companionExpression, kstHour, type CompanionScene } from '../../lib/companion/expression';
import { grantCompanionGifts, ownedCompanionItems } from '../../lib/companion/gifts';
import { pickCompanionLine, roomTrigger } from '../../lib/companion/lines';
import { FIRST_VISIT_ITEM, VISIT_MARKER, companionPlan, kstDayIndex, markFirstVisit, markVisit, visitDue } from '../../lib/companion/unlock';

const ELEM = AGE_BANDS.filter(isElementary);
const progress = (stars: number, items?: Record<string, string>): Progress =>
  ({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...(items ? { items } : {}) }) as unknown as Progress;
const noon = (d: string) => new Date(`${d}T03:00:00Z`);
const EVEN = noon('2026-12-15');
const ODD = noon('2026-12-14');
const L = (n: number) => starsAtLevel(n);
const plan = (stars: number, items?: Record<string, string>) => companionPlan('middle', stars, items);

describe('kstDayIndex', () => {
  it('differs by one per day and flips parity', () => {
    expect(kstDayIndex(EVEN) - kstDayIndex(ODD)).toBe(1);
    expect(kstDayIndex(EVEN) % 2).toBe(0);
    expect(kstDayIndex(ODD) % 2).toBe(1);
  });
});

describe('visitDue / markVisit', () => {
  const visited = { [FIRST_VISIT_ITEM]: '2026-12-01' };
  it('level 4: never', () => { expect(visitDue(plan(L(5) - 1, visited), visited, EVEN)).toBe(false); });
  it('level 5 before the first visit: first visit takes over, not a daily visit', () => {
    expect(visitDue(plan(L(5)), undefined, EVEN)).toBe(false);
  });
  it('level 5 right after the first visit: not due the same day; next even day due, odd day not', () => {
    const p = markFirstVisit(progress(L(5)), 'middle', EVEN);
    expect(p.items?.[VISIT_MARKER]).toBe(kstDay(EVEN));
    expect(visitDue(plan(L(5), p.items), p.items, EVEN)).toBe(false);
    expect(visitDue(plan(L(5), p.items), p.items, noon('2026-12-17'))).toBe(true);
    expect(visitDue(plan(L(5), p.items), p.items, noon('2026-12-16'))).toBe(false);
  });
  it('level 9 due on an even day, level 10 has a spot instead', () => {
    expect(visitDue(plan(L(9), visited), visited, EVEN)).toBe(true);
    expect(visitDue(plan(L(10), visited), visited, EVEN)).toBe(false);
  });
  it('odd day: not due', () => { expect(visitDue(plan(L(6), visited), visited, ODD)).toBe(false); });
  it('a stored future date is not today, so it is due again on the next even day', () => {
    const items = { ...visited, [VISIT_MARKER]: '2030-01-01' };
    expect(visitDue(plan(L(6), items), items, EVEN)).toBe(true);
  });
  it('markVisit writes today once and returns the same object on the second call', () => {
    const p = progress(L(6), visited);
    const once = markVisit(p, 'middle', EVEN);
    expect(once.items?.[VISIT_MARKER]).toBe(kstDay(EVEN));
    expect(once.items?.[FIRST_VISIT_ITEM]).toBe('2026-12-01'); // first-visit day is never overwritten
    expect(markVisit(once, 'middle', EVEN)).toBe(once);
  });
  it('markVisit: level 4 returns the same object; first visit writes both markers', () => {
    const low = progress(L(5) - 1);
    expect(markVisit(low, 'middle', EVEN)).toBe(low);
    const first = markVisit(progress(L(5)), 'middle', EVEN);
    expect(first.items?.[FIRST_VISIT_ITEM]).toBe(kstDay(EVEN));
    expect(first.items?.[VISIT_MARKER]).toBe(kstDay(EVEN));
  });
  it.each(ELEM)('%s: never due, same object', (band) => {
    const p = progress(100000, visited);
    expect(visitDue(companionPlan(band, 100000, visited), visited, EVEN)).toBe(false);
    expect(markVisit(p, band, EVEN)).toBe(p);
  });
});

describe('grantCompanionGifts', () => {
  const grant = (stars: number) => grantCompanionGifts(progress(stars), 'middle', EVEN, ALL_COMPANION_ITEMS);
  it('level 14 has no wear, level 15 has three', () => {
    expect(Object.keys(grant(L(15) - 1).items ?? {}).filter((id) => ['pal-hat', 'pal-scarf', 'pal-ball'].includes(id))).toEqual([]);
    expect(Object.keys(grant(L(15)).items ?? {})).toEqual(expect.arrayContaining(['pal-hat', 'pal-scarf', 'pal-ball']));
  });
  it('the frame comes at level 20 (19 does not)', () => {
    expect(grant(L(20) - 1).items?.['pal-frame']).toBeUndefined();
    expect(grant(L(20)).items?.['pal-frame']).toBe(kstDay(EVEN));
  });
  it('cushion at level 8, not 7', () => {
    expect(grant(L(8) - 1).items?.['pal-cushion']).toBeUndefined();
    expect(grant(L(8)).items?.['pal-cushion']).toBe(kstDay(EVEN));
  });
  it('never writes the invite card (the first visit does) or the visit marker', () => {
    const items = grant(L(30)).items ?? {};
    expect(items[FIRST_VISIT_ITEM]).toBeUndefined();
    expect(items[VISIT_MARKER]).toBeUndefined();
  });
  it('is idempotent: the second call returns the same object and keeps the first day', () => {
    const once = grant(L(20));
    expect(grantCompanionGifts(once, 'middle', ODD, ALL_COMPANION_ITEMS)).toBe(once);
  });
  it.each(ELEM)('%s: refused', (band) => {
    const p = progress(100000);
    expect(grantCompanionGifts(p, band, EVEN, ALL_COMPANION_ITEMS)).toBe(p);
    expect(ownedCompanionItems({ ...p, items: { 'pal-hat': '2026-12-01' } }, band, ALL_COMPANION_ITEMS)).toEqual([]);
  });
});

describe('companionExpression (ADR 0023 3절)', () => {
  const bed = plan(L(10));
  const beside = plan(L(15));
  const hidden = companionPlan('elem-3', 100000);
  const ex = (p: typeof bed, scene: CompanionScene, hour = 12) => companionExpression({ plan: p, scene, hour });
  it('row 1: hidden plan is default whatever the scene', () => { expect(ex(hidden, 'levelUp')).toBe('default'); });
  it('row 2: levelUp / sticker cheer, even asleep on the bed at night', () => {
    expect(ex(bed, 'levelUp', 23)).toBe('cheer');
    expect(ex(bed, 'sticker')).toBe('cheer');
  });
  it('row 3: visit / placed are happy', () => {
    expect(ex(beside, 'visit')).toBe('happy');
    expect(ex(bed, 'placed', 23)).toBe('happy');
  });
  it('row 4: knock is curious', () => { expect(ex(plan(L(5)), 'knock')).toBe('curious'); });
  it('row 5: sleepy only idle on the bed from 21:00 to 06:59', () => {
    expect(ex(bed, 'idle', 20)).toBe('default');
    expect(ex(bed, 'idle', 21)).toBe('sleepy');
    expect(ex(bed, 'idle', 6)).toBe('sleepy');
    expect(ex(bed, 'idle', 7)).toBe('default');
    expect(ex(beside, 'idle', 23)).toBe('default');
  });
  it('row 6: everything else is default', () => { expect(ex(beside, 'idle')).toBe('default'); });
  it('kstHour reads the Korean hour', () => {
    expect(kstHour(new Date('2026-12-14T12:00:00Z'))).toBe(21);
    expect(kstHour(new Date('2026-12-14T14:59:00Z'))).toBe(23);
    expect(kstHour(new Date('2026-12-14T15:00:00Z'))).toBe(0);
  });
});

describe('pickCompanionLine / roomTrigger', () => {
  it.each(LINE_TRIGGERS)('finds a line for %s on middle, deterministic by seed', (t) => {
    const a = pickCompanionLine(ALL_COMPANION_LINES, 'middle', t, 4);
    expect(a?.trigger).toBe(t);
    expect(pickCompanionLine(ALL_COMPANION_LINES, 'middle', t, 4)).toBe(a);
  });
  it.each(ELEM)('%s gets null even with lines in hand', (band) => {
    for (const t of LINE_TRIGGERS) expect(pickCompanionLine(ALL_COMPANION_LINES, band, t, 0)).toBeNull();
  });
  it('bad seeds do not throw', () => {
    expect(pickCompanionLine(ALL_COMPANION_LINES, 'high', 'correct-cheer', Number.NaN)).not.toBeNull();
    expect(pickCompanionLine(ALL_COMPANION_LINES, 'high', 'correct-cheer', -7)).not.toBeNull();
  });
  it('roomTrigger by spot and level', () => {
    expect(roomTrigger('none', 7, false)).toBeNull();
    expect(roomTrigger('beside', 7, false)).toBe('level-8-greeting');
    expect(roomTrigger('bed', 10, false)).toBe('level-10-spot');
    expect(roomTrigger('bed', 10, true)).toBe('expression-sleepy');
    expect(roomTrigger('beside', 15, false)).toBe('level-15-stay');
    expect(roomTrigger('beside', 20, false)).toBe('level-20-frame');
  });
});

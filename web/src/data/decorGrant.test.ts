import { describe, expect, it } from 'vitest';
import { DECOR_CATALOG } from '../data/decorSource';
import { grantDecor, nextStarGift, ownsDecor } from '../lib/decor';
import { emptyProgress, type Progress } from '../lib/learning';

const NOW = new Date('2026-12-01T03:00:00Z');
const DAY = '2026-12-01';
const withStars = (stars: number, extra: Partial<Progress> = {}): Progress => ({ ...emptyProgress(), stars, ...extra });
const ids = (list: readonly { id: string }[]) => list.map((d) => d.id);
const byId = (id: string) => {
  const def = DECOR_CATALOG.find((d) => d.id === id);
  if (!def) throw new Error(id);
  return def;
};
const stickers = (list: readonly string[]) => Object.fromEntries(list.map((id) => [id, '2026-11-01']));

describe('grantDecor: star steps', () => {
  it('grants nothing one star before the first step', () => {
    const p = withStars(4);
    const r = grantDecor(p, '1-2', DECOR_CATALOG, NOW);
    expect(r.granted).toEqual([]);
    expect(r.progress).toBe(p);
  });

  it('grants the first item at exactly 5 stars, dated in KST, and marks it unseen', () => {
    const r = grantDecor(withStars(5), '1-2', DECOR_CATALOG, NOW);
    expect(ids(r.granted)).toEqual(['head-ribbon']);
    expect(r.progress.items).toEqual({ 'head-ribbon': DAY });
    expect(r.progress.unseenItems).toEqual(['head-ribbon']);
  });

  it('grants several steps at once when stars jump over them', () => {
    const r = grantDecor(withStars(22), '3-4', DECOR_CATALOG, NOW);
    expect(ids(r.granted)).toEqual(['head-ribbon', 'face-round', 'bg-sky']);
  });

  it('uses the band table: 30 stars is step 4 for grades 1-4, 35 for grades 5-6', () => {
    expect(ids(grantDecor(withStars(30), '3-4', DECOR_CATALOG, NOW).granted)).toContain('furn-bed');
    expect(ids(grantDecor(withStars(34), '5-6', DECOR_CATALOG, NOW).granted)).not.toContain('furn-bed');
    expect(ids(grantDecor(withStars(35), '5-6', DECOR_CATALOG, NOW).granted)).toContain('furn-bed');
  });

  it('grants all 25 star items at the top total of the band', () => {
    const r20 = grantDecor(withStars(500), '5-6', DECOR_CATALOG, NOW);
    expect(r20.granted.filter((d) => d.source.by === 'stars')).toHaveLength(20);
    const r = grantDecor(withStars(1200), '5-6', DECOR_CATALOG, NOW);
    expect(r.granted.filter((d) => d.source.by === 'stars')).toHaveLength(25);
    expect(grantDecor(withStars(369), '1-2', DECOR_CATALOG, NOW).granted.filter((d) => d.source.by === 'stars')).toHaveLength(19);
  });

  it('is idempotent: a second call grants nothing and returns the same object', () => {
    const first = grantDecor(withStars(100), '3-4', DECOR_CATALOG, NOW);
    const second = grantDecor(first.progress, '3-4', DECOR_CATALOG, NOW);
    expect(second.granted).toEqual([]);
    expect(second.progress).toBe(first.progress);
  });

  it('never takes items back: a grade-band change keeps them and only adds newly reachable ones', () => {
    const first = grantDecor(withStars(34), '1-2', DECOR_CATALOG, NOW); // 1-2 owns the bed
    expect(first.progress.items).toHaveProperty('furn-bed');
    const second = grantDecor(first.progress, '5-6', DECOR_CATALOG, NOW);
    expect(second.granted).toEqual([]);
    expect(second.progress.items).toHaveProperty('furn-bed');
  });

  it('keeps the grant date of items it already gave', () => {
    const first = grantDecor(withStars(5), '1-2', DECOR_CATALOG, new Date('2026-11-20T00:00:00Z'));
    const second = grantDecor(first.progress, '1-2', DECOR_CATALOG, NOW);
    expect(second.progress.items?.['head-ribbon']).toBe('2026-11-20');
  });

  it('does not duplicate an id already in unseenItems', () => {
    const p = withStars(5, { unseenItems: ['head-ribbon'] });
    expect(grantDecor(p, '1-2', DECOR_CATALOG, NOW).progress.unseenItems).toEqual(['head-ribbon']);
  });
});

describe('grantDecor: sticker sets', () => {
  const attendance = ['first-game', 'streak-3', 'streak-7', 'streak-14', 'streak-30'];

  it('does not grant the flag with 4 of 5 attendance stickers, grants it with 5', () => {
    expect(grantDecor(withStars(0, { stickers: stickers(attendance.slice(1)) }), '3-4', DECOR_CATALOG, NOW).granted).toEqual([]);
    const r = grantDecor(withStars(0, { stickers: stickers(attendance) }), '3-4', DECOR_CATALOG, NOW);
    expect(ids(r.granted)).toEqual(['hand-flag']);
  });

  it('grants the explorer hat at 6 of the 12 pack stickers, the sofa only at 12', () => {
    const packs = DECOR_CATALOG.find((d) => d.id === 'furn-sofa')?.source;
    if (packs?.by !== 'set') throw new Error('sofa is a set item');
    expect(ids(grantDecor(withStars(0, { stickers: stickers(packs.stickers.slice(0, 5)) }), '3-4', DECOR_CATALOG, NOW).granted)).toEqual([]);
    expect(ids(grantDecor(withStars(0, { stickers: stickers(packs.stickers.slice(0, 6)) }), '3-4', DECOR_CATALOG, NOW).granted)).toEqual(['head-explorer']);
    expect(ids(grantDecor(withStars(0, { stickers: stickers(packs.stickers.slice(0, 11)) }), '3-4', DECOR_CATALOG, NOW).granted)).toEqual(['head-explorer']);
    expect(ids(grantDecor(withStars(0, { stickers: stickers(packs.stickers) }), '3-4', DECOR_CATALOG, NOW).granted)).toEqual([
      'head-explorer',
      'furn-sofa',
    ]);
  });

  it('completing the star set (4 stickers) gives the lamp; unknown sticker ids do not count', () => {
    const star4 = ['stars-10', 'stars-30', 'stars-100', 'perfect'];
    expect(grantDecor(withStars(0, { stickers: stickers([...star4.slice(0, 3), 'made-up']) }), '3-4', DECOR_CATALOG, NOW).granted).toEqual([]);
    expect(ids(grantDecor(withStars(0, { stickers: stickers(star4) }), '3-4', DECOR_CATALOG, NOW).granted)).toEqual(['floor-lamp']);
  });

  it('grants the basic cape at 21 stickers and the treasure map at 12 treasure stickers', () => {
    const basic = DECOR_CATALOG.find((d) => d.id === 'neck-cape')?.source;
    const treasure = DECOR_CATALOG.find((d) => d.id === 'wall-map')?.source;
    if (basic?.by !== 'set' || treasure?.by !== 'set') throw new Error('set items');
    expect(basic.stickers).toHaveLength(21);
    expect(grantDecor(withStars(0, { stickers: stickers(basic.stickers.slice(1)) }), '3-4', DECOR_CATALOG, NOW).granted.some((d) => d.id === 'neck-cape')).toBe(false);
    expect(grantDecor(withStars(0, { stickers: stickers(basic.stickers) }), '3-4', DECOR_CATALOG, NOW).granted.some((d) => d.id === 'neck-cape')).toBe(true);
    expect(ids(grantDecor(withStars(0, { stickers: stickers(treasure.stickers) }), '3-4', DECOR_CATALOG, NOW).granted)).toEqual(['wall-map']);
  });

  it('never grants box items', () => {
    const r = grantDecor(withStars(9999, { stickers: stickers(DECOR_CATALOG.flatMap((d) => (d.source.by === 'set' ? d.source.stickers : []))) }), '5-6', DECOR_CATALOG, NOW);
    expect(r.granted.some((d) => d.source.by === 'box')).toBe(false);
    expect(r.granted).toHaveLength(31);
  });
});

describe('ownsDecor and nextStarGift', () => {
  it('always owns the default room and only owns others when stored', () => {
    expect(ownsDecor(emptyProgress(), byId('bg-cream'))).toBe(true);
    expect(ownsDecor(emptyProgress(), byId('head-ribbon'))).toBe(false);
    expect(ownsDecor(withStars(0, { items: { 'head-ribbon': DAY } }), byId('head-ribbon'))).toBe(true);
    expect(ownsDecor(withStars(0, { items: {} }), byId('head-ribbon'))).toBe(false);
  });

  it('points at the first star item with the stars left and the bar ends', () => {
    const gift = nextStarGift(withStars(2), '1-2', DECOR_CATALOG);
    expect(gift).toMatchObject({ starsLeft: 3, from: 0, to: 5 });
    expect(gift?.item.id).toBe('head-ribbon');
  });

  it('moves on after a grant and clamps starsLeft at 0 when an item is not granted yet', () => {
    const after = grantDecor(withStars(12), '3-4', DECOR_CATALOG, NOW).progress;
    expect(nextStarGift(after, '3-4', DECOR_CATALOG)).toMatchObject({ starsLeft: 8, from: 10, to: 20 });
    expect(nextStarGift(withStars(50), '3-4', DECOR_CATALOG)?.starsLeft).toBe(0);
  });

  it('returns null when every star item is owned', () => {
    const all = grantDecor(withStars(1200), '5-6', DECOR_CATALOG, NOW).progress;
    expect(nextStarGift(all, '5-6', DECOR_CATALOG)).toBeNull();
  });
});

describe('V3: high star milestones 21..25 (450..1200)', () => {
  it('V3-1: enforces exact step-21 boundaries per grade band (449/450, 519/520, 599/600)', () => {
    expect(ids(grantDecor(withStars(449), '1-2', DECOR_CATALOG, NOW).granted)).not.toContain('head-crown');
    expect(ids(grantDecor(withStars(450), '1-2', DECOR_CATALOG, NOW).granted)).toContain('head-crown');

    expect(ids(grantDecor(withStars(519), '3-4', DECOR_CATALOG, NOW).granted)).not.toContain('head-crown');
    expect(ids(grantDecor(withStars(520), '3-4', DECOR_CATALOG, NOW).granted)).toContain('head-crown');

    expect(ids(grantDecor(withStars(599), '5-6', DECOR_CATALOG, NOW).granted)).not.toContain('head-crown');
    expect(ids(grantDecor(withStars(600), '5-6', DECOR_CATALOG, NOW).granted)).toContain('head-crown');
  });

  it('V3-2 & V3-5: grants multiple steps at once without spending stars or duplicating', () => {
    const step20 = grantDecor(withStars(370), '1-2', DECOR_CATALOG, NOW).progress;
    const jumped = grantDecor({ ...step20, stars: 550 }, '1-2', DECOR_CATALOG, NOW);
    expect(ids(jumped.granted)).toEqual(['head-crown', 'furn-telescope']);
    expect(jumped.progress.stars).toBe(550);
    const again = grantDecor(jumped.progress, '1-2', DECOR_CATALOG, NOW);
    expect(again.granted).toEqual([]);
  });

  it('V3-3: step 20 moves on to step 21 (450/520/600), step 25 yields null', () => {
    const at20 = grantDecor(withStars(370), '1-2', DECOR_CATALOG, NOW).progress;
    const gift21 = nextStarGift(at20, '1-2', DECOR_CATALOG);
    expect(gift21?.item.id).toBe('head-crown');
    expect(gift21).toMatchObject({
      starsLeft: 80,
      from: 370,
      to: 450,
    });
    const at25 = grantDecor(withStars(1000), '1-2', DECOR_CATALOG, NOW).progress;
    expect(nextStarGift(at25, '1-2', DECOR_CATALOG)).toBeNull();
  });

  it('V3-4: changing grade band never revokes earned high-milestone items', () => {
    const earned = grantDecor(withStars(450), '1-2', DECOR_CATALOG, NOW).progress;
    expect(earned.items).toHaveProperty('head-crown');
    const switched = grantDecor(earned, '5-6', DECOR_CATALOG, NOW);
    expect(switched.progress.items).toHaveProperty('head-crown');
    expect(switched.granted).toEqual([]);
    const reached = grantDecor({ ...switched.progress, stars: 600 }, '5-6', DECOR_CATALOG, NOW);
    expect(reached.granted).toEqual([]);
  });
});

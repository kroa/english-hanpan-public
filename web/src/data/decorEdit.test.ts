import { describe, expect, it } from 'vitest';
import {
  clearRoomSlot,
  emptyRoom,
  hasUnseenIn,
  markItemsSeen,
  placeInRoom,
  placeNewItems,
  resolveOutfit,
  resolveRoom,
  setBackground,
  toggleWear,
  wearNewItems,
} from '../lib/decorEdit';
import { emptyProgress, type Progress } from '../lib/learning';
import { DECOR_CATALOG } from './decorSource';

const DAY = '2026-12-01';
const def = (id: string) => {
  const d = DECOR_CATALOG.find((x) => x.id === id);
  if (!d) throw new Error(id);
  return d;
};
const owned = (ids: readonly string[], extra: Partial<Progress> = {}): Progress => ({
  ...emptyProgress(),
  items: Object.fromEntries(ids.map((id) => [id, DAY])),
  ...extra,
});

describe('resolveOutfit', () => {
  it('returns owned items in their own slot', () => {
    const p = owned(['head-ribbon', 'neck-scarf'], { outfit: { head: 'head-ribbon', neck: 'neck-scarf' } });
    const r = resolveOutfit(p, DECOR_CATALOG);
    expect(r.head?.id).toBe('head-ribbon');
    expect(r.neck?.id).toBe('neck-scarf');
  });

  it('treats not-owned, wrong-slot, unknown and room ids as empty', () => {
    const p = owned(['head-ribbon'], {
      outfit: { head: 'head-party', face: 'head-ribbon', neck: 'retired-thing', hand: 'furn-bed' },
    });
    expect(resolveOutfit(p, DECOR_CATALOG)).toEqual({});
  });

  it('survives corrupt values and giant strings', () => {
    const bad = { outfit: { head: 5, face: 'x'.repeat(100_000), neck: null } } as unknown as Progress;
    expect(resolveOutfit({ ...emptyProgress(), ...bad }, DECOR_CATALOG)).toEqual({});
    expect(resolveOutfit(emptyProgress(), DECOR_CATALOG)).toEqual({});
  });
});

describe('resolveRoom', () => {
  it('uses the default room when nothing is stored, not owned, or not a background', () => {
    expect(resolveRoom(emptyProgress(), DECOR_CATALOG).bg?.id).toBe('bg-cream');
    const notOwned = { ...emptyProgress(), room: { bg: 'bg-sky', ...emptyRoom() } };
    expect(resolveRoom(notOwned, DECOR_CATALOG).bg?.id).toBe('bg-cream');
    const wrongKind = owned(['furn-bed'], { room: { bg: 'furn-bed', ...emptyRoom() } });
    expect(resolveRoom(wrongKind, DECOR_CATALOG).bg?.id).toBe('bg-cream');
  });

  it('shows owned items of the right kind and drops the rest', () => {
    const p = owned(['bg-sky', 'furn-bed', 'wall-clock'], {
      room: {
        bg: 'bg-sky',
        furniture: ['furn-bed', 'furn-desk', 'wall-clock'], // desk not owned, clock is a wall item
        wall: ['wall-clock', 'furn-bed'],
        floor: ['nope', null],
      },
    });
    const r = resolveRoom(p, DECOR_CATALOG);
    expect(r.bg?.id).toBe('bg-sky');
    expect(r.furniture.map((d) => d?.id ?? null)).toEqual(['furn-bed', null, null]);
    expect(r.wall.map((d) => d?.id ?? null)).toEqual(['wall-clock', null]);
    expect(r.floor).toEqual([null, null]);
  });

  it('shows an id only once', () => {
    const p = owned(['furn-bed'], { room: { furniture: ['furn-bed', 'furn-bed', 'furn-bed'], wall: [], floor: [] } });
    expect(resolveRoom(p, DECOR_CATALOG).furniture.filter(Boolean)).toHaveLength(1);
  });

  it('copes with short or missing arrays', () => {
    const p = owned(['furn-bed'], { room: { furniture: ['furn-bed'] } as unknown as NonNullable<Progress['room']> });
    const r = resolveRoom(p, DECOR_CATALOG);
    expect(r.furniture).toHaveLength(3);
    expect(r.wall).toHaveLength(2);
  });
});

describe('edit functions', () => {
  it('toggleWear puts on, replaces within the slot, and takes off on a second tap', () => {
    const on = toggleWear(undefined, def('head-ribbon'));
    expect(on).toEqual({ head: 'head-ribbon' });
    expect(toggleWear(on, def('head-party'))).toEqual({ head: 'head-party' });
    expect(toggleWear(on, def('face-round'))).toEqual({ head: 'head-ribbon', face: 'face-round' });
    expect(toggleWear(on, def('head-ribbon'))).toEqual({});
    expect(toggleWear(on, def('furn-bed'))).toBe(on);
  });

  it('placeInRoom moves an id between spots and ignores bad spots and wrong kinds', () => {
    const a = placeInRoom(undefined, def('furn-bed'), 0);
    expect(a.furniture).toEqual(['furn-bed', null, null]);
    expect(placeInRoom(a, def('furn-bed'), 2).furniture).toEqual([null, null, 'furn-bed']);
    expect(placeInRoom(a, def('furn-desk'), 0).furniture).toEqual(['furn-desk', null, null]);
    expect(placeInRoom(a, def('furn-bed'), 3)).toBe(a);
    expect(placeInRoom(a, def('furn-bed'), -1)).toBe(a);
    expect(placeInRoom(a, def('furn-bed'), 0.5)).toBe(a);
    expect(placeInRoom(a, def('head-ribbon'), 0)).toBe(a);
    expect(placeInRoom(a, def('bg-sky'), 0)).toBe(a);
  });

  it('clearRoomSlot empties one spot', () => {
    const a = placeInRoom(placeInRoom(undefined, def('wall-clock'), 0), def('wall-frame'), 1);
    expect(clearRoomSlot(a, 'wall', 0).wall).toEqual([null, 'wall-frame']);
    expect(clearRoomSlot(a, 'wall', 9).wall).toEqual(['wall-clock', 'wall-frame']);
  });

  it('setBackground stores a background and removes it for the default room', () => {
    const a = setBackground(placeInRoom(undefined, def('furn-bed'), 1), def('bg-forest'));
    expect(a.bg).toBe('bg-forest');
    expect(a.furniture).toEqual([null, 'furn-bed', null]);
    expect('bg' in setBackground(a, def('bg-cream'))).toBe(false);
    expect(setBackground(a, def('furn-bed'))).toBe(a);
  });

  it('markItemsSeen removes some or all ids and keeps the same object when nothing changes', () => {
    const p = owned(['head-ribbon', 'furn-bed'], { unseenItems: ['head-ribbon', 'furn-bed'] });
    expect(markItemsSeen(p, ['head-ribbon']).unseenItems).toEqual(['furn-bed']);
    expect(markItemsSeen(p).unseenItems).toEqual([]);
    expect(markItemsSeen(p, ['other'])).toBe(p);
    expect(markItemsSeen(emptyProgress())).toEqual(emptyProgress());
  });
});

describe('new-item card actions', () => {
  it('wearNewItems puts on the first new item of each slot and ignores room items', () => {
    const out = wearNewItems({ neck: 'neck-bowtie' }, [def('head-ribbon'), def('head-party'), def('furn-bed'), def('face-round')]);
    expect(out).toEqual({ neck: 'neck-bowtie', head: 'head-ribbon', face: 'face-round' });
    expect(wearNewItems(undefined, [def('furn-bed')])).toEqual({});
  });

  it('placeNewItems puts props on the first empty spot of their kind and a background in place', () => {
    const room = placeNewItems(undefined, [def('furn-bed'), def('furn-desk'), def('bg-sky'), def('floor-plant')]);
    expect(room.furniture).toEqual(['furn-bed', 'furn-desk', null]);
    expect(room.bg).toBe('bg-sky');
    expect(room.floor).toEqual(['floor-plant', null]);
  });

  it('placeNewItems skips a prop when its kind is full, and never pushes anything out', () => {
    const full = { furniture: ['furn-bed', 'furn-desk', 'furn-shelf'], wall: [null, null], floor: [null, null] };
    expect(placeNewItems(full, [def('furn-sofa')])).toEqual(full);
  });

  it('placeNewItems fills a gap left in the middle and does not place an id twice', () => {
    const gap = { furniture: ['furn-bed', null, 'furn-desk'], wall: [null, null], floor: [null, null] };
    expect(placeNewItems(gap, [def('furn-sofa')]).furniture).toEqual(['furn-bed', 'furn-sofa', 'furn-desk']);
    expect(placeNewItems(gap, [def('furn-bed')]).furniture).toEqual(['furn-bed', null, 'furn-desk']);
  });

  it('placeNewItems ignores wear items and treats the default room as removing the stored background', () => {
    expect(placeNewItems(undefined, [def('head-ribbon')])).toEqual(emptyRoom());
    expect('bg' in placeNewItems({ ...emptyRoom(), bg: 'bg-sky' }, [def('bg-cream')])).toBe(false);
  });

  it('with an owner, placeInRoom, setBackground and placeNewItems refuse items that record does not own', () => {
    const p = owned(['furn-bed', 'bg-sky']);
    expect(placeInRoom(undefined, def('furn-desk'), 0, p).furniture).toEqual([null, null, null]);
    expect(placeInRoom(undefined, def('furn-bed'), 0, p).furniture).toEqual(['furn-bed', null, null]);
    expect(setBackground(undefined, def('bg-forest'), p).bg).toBeUndefined();
    expect(setBackground(undefined, def('bg-sky'), p).bg).toBe('bg-sky');
    expect('bg' in setBackground({ ...emptyRoom(), bg: 'bg-sky' }, def('bg-cream'), p)).toBe(false); // the default room is always owned
    const room = placeNewItems(undefined, [def('furn-desk'), def('furn-bed'), def('bg-space')], p);
    expect(room.furniture).toEqual(['furn-bed', null, null]);
    expect(room.bg).toBeUndefined();
  });

  it('hasUnseenIn separates closet items from room items', () => {
    const p: Progress = { ...emptyProgress(), unseenItems: ['bg-sky'] };
    expect(hasUnseenIn(p, DECOR_CATALOG, 'room')).toBe(true);
    expect(hasUnseenIn(p, DECOR_CATALOG, 'wear')).toBe(false);
    expect(hasUnseenIn(emptyProgress(), DECOR_CATALOG, 'room')).toBe(false);
  });
});

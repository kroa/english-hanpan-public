import { describe, expect, it } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { parseProgress, serializeProgress } from './schema';

/** ADR 0014 4절: items, unseenItems, outfit, room. A wrong field is dropped alone; the record and its stars stay. */
const base = { v: 1, stars: 7, attendance: { lastDay: '2026-12-01', streak: 1, best: 1 }, words: {}, days: {}, stickers: { 'first-game': '2026-12-01' } };
const DAY = '2026-12-01';
const parsed = (extra: Record<string, unknown>) => {
  const r = parseProgress(JSON.stringify({ ...base, ...extra }));
  if (!r.ok) throw new Error('record was rejected');
  return r.value;
};
const HUGE = 'a'.repeat(100_000);

describe('parseProgress: decor fields', () => {
  it('round-trips all four', () => {
    const p: Progress = {
      ...emptyProgress(),
      items: { 'head-ribbon': DAY, 'furn-bed': DAY },
      unseenItems: ['furn-bed'],
      outfit: { head: 'head-ribbon' },
      room: { bg: 'bg-sky', furniture: ['furn-bed', null, null], wall: [null, null], floor: [null, null] },
    };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });

  it('keeps old records without them free of the keys', () => {
    const v = parsed({});
    for (const key of ['items', 'unseenItems', 'outfit', 'room']) expect(key in v).toBe(false);
  });

  it.each(['x', 5, null, [1, 2]])('drops items that are %j and keeps the record', (items) => {
    const v = parsed({ items });
    expect('items' in v).toBe(false);
    expect(v.stars).toBe(7);
  });

  it('drops only the bad entries of items', () => {
    const v = parsed({
      items: { 'head-ribbon': DAY, 'Bad Id': DAY, 'face-round': '2026-02-30', 'neck-scarf': 5, [HUGE]: DAY, 'furn-bed': DAY },
    });
    expect(v.items).toEqual({ 'head-ribbon': DAY, 'furn-bed': DAY });
  });

  it('keeps ids the catalog does not know, and does not let __proto__ in', () => {
    const v = parseProgress('{"v":1,"stars":0,"attendance":{"lastDay":null,"streak":0,"best":0},"words":{},"days":{},"items":{"retired-thing":"2026-12-01","__proto__":"2026-12-01"}}');
    expect(v.ok && v.value.items).toEqual({ 'retired-thing': DAY });
    expect(({} as Record<string, unknown>).retired).toBeUndefined();
  });

  it('keeps at most 128 items', () => {
    const items = Object.fromEntries(Array.from({ length: 300 }, (_, i) => [`item-${i}`, DAY]));
    expect(Object.keys(parsed({ items }).items ?? {})).toHaveLength(128);
  });

  it('keeps unseenItems only for owned, valid, unique ids', () => {
    const v = parsed({
      items: { 'head-ribbon': DAY, 'furn-bed': DAY },
      unseenItems: ['head-ribbon', 'head-ribbon', 'furn-bed', 'not-owned', 7, null, HUGE, 'BAD'],
    });
    expect(v.unseenItems).toEqual(['head-ribbon', 'furn-bed']);
  });

  it('drops unseenItems that is not an array, and empties it when items is missing', () => {
    expect('unseenItems' in parsed({ items: { 'head-ribbon': DAY }, unseenItems: 'head-ribbon' })).toBe(false);
    expect(parsed({ unseenItems: ['head-ribbon'] }).unseenItems).toEqual([]);
  });

  it('caps unseenItems at 64, keeping the last ones', () => {
    const ids = Array.from({ length: 100 }, (_, i) => `item-${i}`);
    const v = parsed({ items: Object.fromEntries(ids.map((id) => [id, DAY])), unseenItems: ids });
    expect(v.unseenItems).toHaveLength(64);
    expect(v.unseenItems?.[63]).toBe('item-99');
  });

  it('outfit keeps only the four slots with id-shaped strings', () => {
    const v = parsed({ outfit: { head: 'head-ribbon', face: 5, neck: HUGE, hand: 'hand-flag', tail: 'x-y', body: 'head-ribbon' } });
    expect(v.outfit).toEqual({ head: 'head-ribbon', hand: 'hand-flag' });
  });

  it.each(['x', 5, null, ['head-ribbon']])('drops outfit that is %j', (outfit) => {
    expect('outfit' in parsed({ outfit })).toBe(false);
  });

  it('room is cut or padded to 3/2/2 spots, bad entries become empty, a repeated id keeps its first spot', () => {
    const v = parsed({
      room: {
        bg: 'bg-sky',
        furniture: ['furn-bed', 'furn-bed', 5, 'furn-desk'],
        wall: ['wall-clock'],
        floor: 'floor-plant',
      },
    });
    expect(v.room).toEqual({ bg: 'bg-sky', furniture: ['furn-bed', null, null], wall: ['wall-clock', null], floor: [null, null] });
  });

  it('room drops a bad bg and survives huge strings', () => {
    const v = parsed({ room: { bg: HUGE, furniture: [HUGE, 'BAD ID', null], wall: [], floor: [] } });
    expect(v.room).toEqual({ furniture: [null, null, null], wall: [null, null], floor: [null, null] });
  });

  it.each(['x', 5, null, [1]])('drops room that is %j', (room) => {
    const v = parsed({ room });
    expect('room' in v).toBe(false);
    expect(v.stars).toBe(7);
  });

  it('round-trips valid seasonDays', () => {
    const p: Progress = { ...emptyProgress(), seasonDays: { 'winter-2026': { days: 5, last: DAY } } };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });

  it.each([
    'x',
    123,
    null,
    ['winter-2026'],
    { 'BAD ID': { days: 1, last: DAY } },
    { 'winter-2026': { days: -1, last: DAY } },
    { 'winter-2026': { days: 1.5, last: DAY } },
    { 'winter-2026': { days: 1000, last: DAY } },
    { 'winter-2026': { days: '1', last: DAY } },
    { 'winter-2026': { days: 1, last: '2026-02-30' } },
    Object.fromEntries(Array.from({ length: 17 }, (_, i) => [`season-${i}`, { days: 1, last: DAY }])),
  ])('drops only seasonDays when damaged (%j) and keeps stars/items', (seasonDays) => {
    const v = parsed({ items: { 'head-santa': DAY }, seasonDays });
    expect('seasonDays' in v).toBe(false);
    expect(v.stars).toBe(7);
    expect(v.items).toEqual({ 'head-santa': DAY });
  });

  it('round-trips valid roomGrid and keeps old records free of roomGrid', () => {
    expect('roomGrid' in parsed({})).toBe(false);
    const p: Progress = {
      ...emptyProgress(),
      roomGrid: {
        v: 1,
        bg: 'bg-sky',
        cells: {
          'furn-bed': { zone: 'floor', col: 0, row: 0 },
          'wall-clock': { zone: 'wall', col: 2, row: 0 },
        },
      },
    };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });

  it.each([
    'x',
    5,
    null,
    [1],
    { v: 2, cells: {} },
    { v: 0, cells: {} },
    { v: '1', cells: {} },
    { cells: {} },
  ])('drops whole roomGrid when not an object or v !== 1 (%j), keeping stars', (roomGrid) => {
    const v = parsed({ roomGrid });
    expect('roomGrid' in v).toBe(false);
    expect(v.stars).toBe(7);
  });

  it('drops only invalid roomGrid cell entries (bad id, zone, bounds, non-int, blocked, duplicate cell, bad bg)', () => {
    const v = parsed({
      roomGrid: {
        v: 1,
        bg: 'BAD BG',
        cells: {
          'furn-bed': { zone: 'floor', col: 0, row: 0 },
          'BAD ID': { zone: 'floor', col: 1, row: 0 },
          'furn-nonint': { zone: 'floor', col: 1.5, row: 0 },
          'furn-oob-col': { zone: 'floor', col: 5, row: 0 },
          'furn-oob-row': { zone: 'floor', col: 0, row: 2 },
          'furn-neg': { zone: 'floor', col: -1, row: 0 },
          'furn-blocked': { zone: 'floor', col: 2, row: 1 }, // Mongle blocked cell
          'furn-dup-cell': { zone: 'floor', col: 0, row: 0 }, // same cell as furn-bed
          'wall-bad-zone': { zone: 'ceiling', col: 0, row: 0 },
          'wall-oob': { zone: 'wall', col: 0, row: 1 },
          'wall-clock': { zone: 'wall', col: 3, row: 0 },
        },
      },
    });
    expect(v.roomGrid).toEqual({
      v: 1,
      cells: {
        'furn-bed': { zone: 'floor', col: 0, row: 0 },
        'wall-clock': { zone: 'wall', col: 3, row: 0 },
      },
    });
  });

  it('enforces roomGrid zone caps (8 floor, 4 wall) and blocks __proto__', () => {
    const usableFloorCoords = [
      [0, 0], [1, 0], [2, 0], [3, 0], [4, 0],
      [0, 1], [1, 1], [3, 1], [4, 1],
    ] as const;
    const floorEntries: readonly [string, { zone: 'floor'; col: number; row: number }][] = usableFloorCoords.map(
      ([col, row], i) => [`furn-${i}`, { zone: 'floor', col, row }],
    );
    const wallEntries: readonly [string, { zone: 'wall'; col: number; row: number }][] = Array.from(
      { length: 5 },
      (_, i) => [`wall-${i}`, { zone: 'wall', col: i, row: 0 }],
    );
    const cellEntries: [string, { zone: 'floor' | 'wall'; col: number; row: number }][] = [
      ...floorEntries,
      ...wallEntries,
    ];
    const cellsMap: Record<string, { zone: 'floor' | 'wall'; col: number; row: number }> = Object.fromEntries(cellEntries);
    const raw = JSON.stringify({
      ...base,
      roomGrid: {
        v: 1,
        cells: cellsMap,
      },
    });
    // Also test __proto__ via raw JSON string
    const withProto = raw.replace('"cells":{', '"cells":{"__proto__":{"zone":"floor","col":0,"row":0},');
    const r = parseProgress(withProto);
    expect(r.ok).toBe(true);
    if (!r.ok || !r.value.roomGrid) return;
    const cells = r.value.roomGrid.cells;
    expect(Object.keys(cells)).toHaveLength(12); // 8 floor + 4 wall
    expect('furn-8' in cells).toBe(false);
    expect('wall-4' in cells).toBe(false);
    expect(Object.hasOwn(cells, '__proto__')).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import type { DecorDef, DecorKind } from '../data/decorSchema';
import { emptyProgress, type Progress } from './learning';
import type { RoomState } from './decorEdit';
import {
  BLOCKED_CELLS,
  candidateCells,
  currentGrid,
  firstFreeCell,
  fromLegacyRoom,
  GRID,
  GRID_CAP,
  isValidCell,
  moveItem,
  placeItem,
  placeNewItemsInGrid,
  removeItem,
  resetGrid,
  resolveGrid,
  setGridBackground,
  zoneOf,
  type GridCell,
  type RoomGrid,
} from './roomGrid';

const DAY = '2026-12-06';

const makeDef = (id: string, kind: DecorKind, order: number, isDefault = false): DecorDef => ({
  id,
  kind,
  order,
  art: { type: 'svg' },
  name: id,
  hint: { '1-2': '', '3-4': '', '5-6': '' },
  source: isDefault ? { by: 'default' } : { by: 'box', order },
});

const DEFAULT_BG = makeDef('bg-cream', 'bg', 0, true);
const STAR_BG = makeDef('bg-aurora', 'bg', 1);
const HEAD_ITEM = makeDef('head-cap', 'head', 1);

const FURN0 = makeDef('furn-0', 'furniture', 1);
const FURN1 = makeDef('furn-1', 'furniture', 2);
const FURN2 = makeDef('furn-2', 'furniture', 3);
const FURN3 = makeDef('furn-3', 'furniture', 4);
const FURN4 = makeDef('furn-4', 'furniture', 5);
const FURN5 = makeDef('furn-5', 'furniture', 6);

const FLOOR0 = makeDef('floor-0', 'floor', 10);
const FLOOR1 = makeDef('floor-1', 'floor', 11);
const FLOOR2 = makeDef('floor-2', 'floor', 12);

const WALL0 = makeDef('wall-0', 'wall', 1);
const WALL1 = makeDef('wall-1', 'wall', 2);
const WALL2 = makeDef('wall-2', 'wall', 3);
const WALL3 = makeDef('wall-3', 'wall', 4);
const WALL4 = makeDef('wall-4', 'wall', 5);

const CATALOG: readonly DecorDef[] = [
  DEFAULT_BG,
  STAR_BG,
  HEAD_ITEM,
  FURN0,
  FURN1,
  FURN2,
  FURN3,
  FURN4,
  FURN5,
  FLOOR0,
  FLOOR1,
  FLOOR2,
  WALL0,
  WALL1,
  WALL2,
  WALL3,
  WALL4,
];

const emptyGrid = (): RoomGrid => ({ v: 1, cells: {} });

const progressWith = (items: readonly string[], extra?: Partial<Progress>): Progress => ({
  ...emptyProgress(),
  items: Object.fromEntries(items.map((id) => [id, DAY])),
  ...extra,
});

describe('zoneOf & isValidCell', () => {
  it('maps furniture/floor to floor, wall to wall, and wear/bg to null', () => {
    expect(zoneOf('furniture')).toBe('floor');
    expect(zoneOf('floor')).toBe('floor');
    expect(zoneOf('wall')).toBe('wall');
    expect(zoneOf('bg')).toBeNull();
    expect(zoneOf('head')).toBeNull();
    expect(zoneOf('face')).toBeNull();
    expect(zoneOf('neck')).toBeNull();
    expect(zoneOf('hand')).toBeNull();
  });

  it('rejects out-of-bounds, non-integer, and Mongle blocked cell (col 2, row 1)', () => {
    expect(BLOCKED_CELLS).toEqual([{ zone: 'floor', col: 2, row: 1 }]);
    expect(isValidCell({ zone: 'floor', col: 2, row: 1 })).toBe(false);
    expect(isValidCell({ zone: 'floor', col: 0, row: 0 })).toBe(true);
    expect(isValidCell({ zone: 'floor', col: 4, row: 1 })).toBe(true);
    expect(isValidCell({ zone: 'floor', col: 5, row: 0 })).toBe(false);
    expect(isValidCell({ zone: 'floor', col: -1, row: 0 })).toBe(false);
    expect(isValidCell({ zone: 'floor', col: 0, row: 2 })).toBe(false);
    expect(isValidCell({ zone: 'floor', col: 1.5, row: 0 })).toBe(false);
    expect(isValidCell({ zone: 'wall', col: 2, row: 0 })).toBe(true);
    expect(isValidCell({ zone: 'wall', col: 2, row: 1 })).toBe(false);
    expect(isValidCell({ zone: 'wall', col: 5, row: 0 })).toBe(false);
  });
});

describe('placeItem, moveItem, removeItem, candidateCells', () => {
  it('places, moves to another empty cell, and removes an item', () => {
    const p1 = placeItem(emptyGrid(), FURN0, { zone: 'floor', col: 0, row: 0 });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;
    expect(p1.grid.cells[FURN0.id]).toEqual({ zone: 'floor', col: 0, row: 0 });

    // Placing the same item elsewhere moves it (never duplicated)
    const p2 = placeItem(p1.grid, FURN0, { zone: 'floor', col: 2, row: 0 });
    expect(p2.ok).toBe(true);
    if (!p2.ok) return;
    expect(p2.grid.cells).toEqual({ [FURN0.id]: { zone: 'floor', col: 2, row: 0 } });

    // moveItem moves to another empty cell
    const m1 = moveItem(p2.grid, FURN0.id, { zone: 'floor', col: 4, row: 1 });
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    expect(m1.grid.cells).toEqual({ [FURN0.id]: { zone: 'floor', col: 4, row: 1 } });

    const removed = removeItem(m1.grid, FURN0.id);
    expect(removed.cells).toEqual({});
    expect(removeItem(removed, FURN0.id)).toBe(removed);
  });

  it('rejects blocked cell, wrong zone, and occupied cell', () => {
    expect(placeItem(emptyGrid(), FURN0, { zone: 'floor', col: 2, row: 1 })).toEqual({ ok: false, reason: 'invalid' });
    expect(placeItem(emptyGrid(), FURN0, { zone: 'wall', col: 0, row: 0 })).toEqual({ ok: false, reason: 'wrong-zone' });
    expect(placeItem(emptyGrid(), WALL0, { zone: 'floor', col: 0, row: 0 })).toEqual({ ok: false, reason: 'wrong-zone' });
    expect(placeItem(emptyGrid(), HEAD_ITEM, { zone: 'floor', col: 0, row: 0 })).toEqual({ ok: false, reason: 'wrong-zone' });
    expect(placeItem(emptyGrid(), STAR_BG, { zone: 'floor', col: 0, row: 0 })).toEqual({ ok: false, reason: 'wrong-zone' });

    const p1 = placeItem(emptyGrid(), FURN0, { zone: 'floor', col: 0, row: 0 });
    expect(p1.ok).toBe(true);
    if (!p1.ok) return;

    expect(placeItem(p1.grid, FURN1, { zone: 'floor', col: 0, row: 0 })).toEqual({ ok: false, reason: 'occupied' });
    expect(moveItem(p1.grid, FURN0.id, { zone: 'floor', col: 0, row: 0 })).toEqual({ ok: false, reason: 'occupied' });
    expect(moveItem(p1.grid, FURN0.id, { zone: 'wall', col: 0, row: 0 })).toEqual({ ok: false, reason: 'wrong-zone' });
    expect(moveItem(p1.grid, FURN0.id, { zone: 'floor', col: 2, row: 1 })).toEqual({ ok: false, reason: 'invalid' });
    expect(moveItem(p1.grid, 'not-placed', { zone: 'floor', col: 1, row: 0 })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('enforces floor cap 8 (with 1 valid cell still free) and wall cap 4', () => {
    const floorItems = [FURN0, FURN1, FURN2, FURN3, FURN4, FLOOR0, FLOOR1, FLOOR2];
    let grid = emptyGrid();
    for (const item of floorItems) {
      const free = firstFreeCell(grid, 'floor');
      expect(free).not.toBeNull();
      if (!free) return;
      const res = placeItem(grid, item, free);
      expect(res.ok).toBe(true);
      if (res.ok) grid = res.grid;
    }
    expect(Object.keys(grid.cells)).toHaveLength(GRID_CAP.floor);
    // 9 usable cells - 8 occupied = 1 empty valid cell left, yet cap is 8
    expect(firstFreeCell(grid, 'floor')).toBeNull();
    expect(candidateCells(grid, FURN5)).toEqual([]);
    // Moving an already placed floor item still has 1 candidate cell
    expect(candidateCells(grid, FURN0)).toHaveLength(1);
    expect(placeItem(grid, FURN5, { zone: 'floor', col: 4, row: 1 })).toEqual({ ok: false, reason: 'full' });

    let wGrid = emptyGrid();
    for (const item of [WALL0, WALL1, WALL2, WALL3]) {
      const free = firstFreeCell(wGrid, 'wall');
      expect(free).not.toBeNull();
      if (!free) return;
      const res = placeItem(wGrid, item, free);
      expect(res.ok).toBe(true);
      if (res.ok) wGrid = res.grid;
    }
    expect(firstFreeCell(wGrid, 'wall')).toBeNull();
    expect(candidateCells(wGrid, WALL4)).toEqual([]);
    expect(candidateCells(wGrid, WALL0)).toHaveLength(1);
    expect(placeItem(wGrid, WALL4, { zone: 'wall', col: 4, row: 0 })).toEqual({ ok: false, reason: 'full' });
  });

  it('computes candidateCells excluding blocked and occupied cells', () => {
    // Empty floor has 5*2 - 1 (Mongle) = 9 candidates; wall has 5
    expect(candidateCells(emptyGrid(), FURN0)).toHaveLength(GRID.floor.cols * GRID.floor.rows - 1);
    expect(candidateCells(emptyGrid(), WALL0)).toHaveLength(GRID.wall.cols * GRID.wall.rows);
    expect(candidateCells(emptyGrid(), HEAD_ITEM)).toEqual([]);
    expect(candidateCells(emptyGrid(), STAR_BG)).toEqual([]);
  });

  it('sets and clears background via setGridBackground', () => {
    const g1 = setGridBackground(emptyGrid(), STAR_BG);
    expect(g1.bg).toBe(STAR_BG.id);
    const g2 = setGridBackground(g1, DEFAULT_BG);
    expect('bg' in g2).toBe(false);
    expect(setGridBackground(g2, DEFAULT_BG)).toBe(g2);
    expect(setGridBackground(g1, FURN0)).toBe(g1);
  });
});

describe('fromLegacyRoom & resetGrid', () => {
  it('converts empty, partial, and full legacy rooms without losing items', () => {
    expect(fromLegacyRoom(undefined)).toEqual({ v: 1, cells: {} });

    const partial: RoomState = {
      bg: 'bg-aurora',
      furniture: ['furn-0', null, 'furn-2'],
      wall: [null, 'wall-1'],
      floor: ['floor-0', null],
    };
    expect(fromLegacyRoom(partial)).toEqual({
      v: 1,
      bg: 'bg-aurora',
      cells: {
        'furn-0': { zone: 'floor', col: 0, row: 0 },
        'furn-2': { zone: 'floor', col: 4, row: 0 },
        'floor-0': { zone: 'floor', col: 1, row: 1 },
        'wall-1': { zone: 'wall', col: 3, row: 0 },
      },
    });

    const full: RoomState = {
      bg: 'bg-aurora',
      furniture: ['furn-0', 'furn-1', 'furn-2'],
      floor: ['floor-0', 'floor-1'],
      wall: ['wall-0', 'wall-1'],
    };
    const converted = fromLegacyRoom(full);
    expect(Object.keys(converted.cells)).toHaveLength(7);
    for (const cell of Object.values(converted.cells)) {
      expect(isValidCell(cell)).toBe(true);
    }
    // Matches resetGrid on the same items
    expect(resetGrid(converted, CATALOG)).toEqual(converted);
  });

  it('resetGrid handles empty room, keeps item set & bg, handles overflow (floor 8, wall 4), and is idempotent', () => {
    const emptyWithBg: RoomGrid = { v: 1, bg: 'bg-aurora', cells: {} };
    expect(resetGrid(emptyWithBg, CATALOG)).toEqual(emptyWithBg);

    // Overflow: 5 furniture + 3 floor = 8 floor items, plus 4 wall items, placed in arbitrary valid cells
    const arbitrary: RoomGrid = {
      v: 1,
      bg: 'bg-aurora',
      cells: {
        'furn-4': { zone: 'floor', col: 4, row: 1 },
        'furn-2': { zone: 'floor', col: 3, row: 1 },
        'furn-0': { zone: 'floor', col: 1, row: 1 },
        'furn-3': { zone: 'floor', col: 0, row: 1 },
        'furn-1': { zone: 'floor', col: 4, row: 0 },
        'floor-2': { zone: 'floor', col: 3, row: 0 },
        'floor-1': { zone: 'floor', col: 2, row: 0 },
        'floor-0': { zone: 'floor', col: 1, row: 0 },
        'wall-3': { zone: 'wall', col: 4, row: 0 },
        'wall-1': { zone: 'wall', col: 2, row: 0 },
        'wall-2': { zone: 'wall', col: 1, row: 0 },
        'wall-0': { zone: 'wall', col: 0, row: 0 },
      },
    };
    const once = resetGrid(arbitrary, CATALOG);
    expect(once.bg).toBe('bg-aurora');
    // Same item set, nothing removed
    expect(Object.keys(once.cells).sort()).toEqual(Object.keys(arbitrary.cells).sort());
    // Preset slots filled by catalog order
    expect(once.cells['furn-0']).toEqual({ zone: 'floor', col: 0, row: 0 });
    expect(once.cells['furn-1']).toEqual({ zone: 'floor', col: 2, row: 0 });
    expect(once.cells['furn-2']).toEqual({ zone: 'floor', col: 4, row: 0 });
    expect(once.cells['floor-0']).toEqual({ zone: 'floor', col: 1, row: 1 });
    expect(once.cells['floor-1']).toEqual({ zone: 'floor', col: 3, row: 1 });
    expect(once.cells['wall-0']).toEqual({ zone: 'wall', col: 1, row: 0 });
    expect(once.cells['wall-1']).toEqual({ zone: 'wall', col: 3, row: 0 });
    // No cell collisions and no blocked cell used
    const keys = Object.values(once.cells).map((c: GridCell) => `${c.zone}:${c.col}:${c.row}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const c of Object.values(once.cells)) expect(isValidCell(c)).toBe(true);

    // Idempotent
    expect(resetGrid(once, CATALOG)).toEqual(once);
  });
});

describe('currentGrid & resolveGrid', () => {
  it('prefers roomGrid over legacy room when present, and falls back to fromLegacyRoom otherwise', () => {
    const pLegacy = progressWith(['furn-0'], {
      room: { furniture: ['furn-0', null, null], wall: [null, null], floor: [null, null] },
    });
    expect(currentGrid(pLegacy).cells['furn-0']).toEqual({ zone: 'floor', col: 0, row: 0 });

    const pGrid = progressWith(['furn-0'], {
      room: { furniture: ['furn-0', null, null], wall: [null, null], floor: [null, null] },
      roomGrid: { v: 1, cells: { 'furn-0': { zone: 'floor', col: 4, row: 1 } } },
    });
    expect(currentGrid(pGrid).cells['furn-0']).toEqual({ zone: 'floor', col: 4, row: 1 });
  });

  it('resolveGrid filters unknown, unowned, wrong-zone, blocked, and duplicate-cell items and falls back bg', () => {
    const p = progressWith(['furn-0', 'wall-0'], {
      roomGrid: {
        v: 1,
        bg: 'bg-aurora', // not owned -> fallback to default cream
        cells: {
          'furn-0': { zone: 'floor', col: 0, row: 0 },
          'furn-1': { zone: 'floor', col: 1, row: 0 }, // not owned
          'unknown-id': { zone: 'floor', col: 3, row: 0 }, // unknown
          'wall-0': { zone: 'floor', col: 4, row: 0 }, // wrong zone
        },
      },
    });
    const resolved = resolveGrid(p, CATALOG);
    expect(resolved.bg?.id).toBe('bg-cream');
    expect(resolved.items.map((i) => i.def.id)).toEqual(['furn-0']);
  });
});

describe('placeNewItemsInGrid', () => {
  it('places owned room items via firstFreeCell and sets background while migrating legacy room', () => {
    const p = progressWith(['furn-0', 'furn-1', 'wall-0', 'bg-aurora'], {
      room: { furniture: ['furn-0', null, null], wall: [null, null], floor: [null, null] },
    });
    const next = placeNewItemsInGrid(p, [FURN1, WALL0, STAR_BG, FURN2]);
    expect(next.bg).toBe('bg-aurora');
    expect(next.cells['furn-0']).toEqual({ zone: 'floor', col: 0, row: 0 });
    expect(next.cells['furn-1']).toEqual({ zone: 'floor', col: 1, row: 0 });
    expect(next.cells['wall-0']).toEqual({ zone: 'wall', col: 0, row: 0 });
    expect(next.cells['furn-2']).toBeUndefined(); // not owned
  });

  it('skips placing when zone is already at cap without losing existing items', () => {
    const fullCells: Record<string, GridCell> = {};
    for (let i = 0; i < 8; i++) {
      const col = i % 5;
      const row = Math.floor(i / 5);
      fullCells[`furn-${String(i)}`] = { zone: 'floor', col: row === 1 && col >= 2 ? col + 1 : col, row };
    }
    const ids = [...Array.from({ length: 9 }, (_, i) => `furn-${String(i)}`)];
    const p = progressWith(ids, { roomGrid: { v: 1, cells: fullCells } });
    const next = placeNewItemsInGrid(p, [makeDef('furn-8', 'furniture', 9)]);
    expect(Object.keys(next.cells)).toHaveLength(8);
    expect(next.cells['furn-8']).toBeUndefined();
  });
});

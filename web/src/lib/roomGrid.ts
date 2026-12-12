/**
 * Free-grid room placement (ADR 0016 4절). Pure: no React, no storage.
 * Stored `roomGrid` values are shape-checked only (storage/schema.ts); ownership and kind-zone match
 * are enforced here at resolve time (`resolveGrid`).
 */
import type { DecorDef, DecorKind } from '../data/decorSchema';
import { ownsDecor } from './decor';
import type { RoomState } from './decorEdit';
import type { Progress } from './learning';

export const GRID_VERSION = 1 as const;

export const GRID = {
  floor: { cols: 5, rows: 2 },
  wall: { cols: 5, rows: 1 },
} as const;

export type Zone = keyof typeof GRID;

export interface GridCell {
  readonly zone: Zone;
  readonly col: number;
  readonly row: number;
}

/** Mongle stands at floor (col 2, row 1), so items can never be placed there (V4-11). */
export const BLOCKED_CELLS: readonly GridCell[] = [{ zone: 'floor', col: 2, row: 1 }];

export const GRID_CAP: Readonly<Record<Zone, number>> = { floor: 8, wall: 4 } as const;

export interface RoomGrid {
  readonly v: typeof GRID_VERSION;
  readonly bg?: string;
  /** itemId → grid cell. Keying by id ensures each item appears at most once. */
  readonly cells: Readonly<Record<string, GridCell>>;
}

export interface PlacedGridItem {
  readonly def: DecorDef;
  readonly cell: GridCell;
}

export interface ResolvedGrid {
  /** Always a background when the catalog has a default one; falls back when missing or unowned. */
  readonly bg: DecorDef | null;
  readonly items: readonly PlacedGridItem[];
}

export type EditResult =
  | { readonly ok: true; readonly grid: RoomGrid }
  | { readonly ok: false; readonly reason: 'occupied' | 'wrong-zone' | 'full' | 'invalid' };

const sameCell = (a: GridCell, b: GridCell): boolean => a.zone === b.zone && a.col === b.col && a.row === b.row;

const cellKey = (c: GridCell): string => `${c.zone}:${c.col}:${c.row}`;

/** Maps a decor kind to its grid zone, or null for wear items and backgrounds. */
export function zoneOf(kind: DecorKind): Zone | null {
  if (kind === 'furniture' || kind === 'floor') return 'floor';
  if (kind === 'wall') return 'wall';
  return null;
}

/** True when `cell` is an integer coordinate inside its zone bounds and not blocked. */
export function isValidCell(cell: GridCell): boolean {
  if (!Object.hasOwn(GRID, cell.zone)) return false;
  if (!Number.isInteger(cell.col) || !Number.isInteger(cell.row)) return false;
  const { cols, rows } = GRID[cell.zone];
  if (cell.col < 0 || cell.col >= cols || cell.row < 0 || cell.row >= rows) return false;
  return !BLOCKED_CELLS.some((b) => sameCell(b, cell));
}

function zoneCount(grid: RoomGrid, zone: Zone): number {
  let count = 0;
  for (const cell of Object.values(grid.cells)) {
    if (cell.zone === zone) count += 1;
  }
  return count;
}

function cellOccupant(grid: RoomGrid, cell: GridCell): string | undefined {
  for (const [id, c] of Object.entries(grid.cells)) {
    if (sameCell(c, cell)) return id;
  }
  return undefined;
}

/**
 * Converts a legacy slot-based `RoomState` into a `RoomGrid` using the fixed migration table
 * (ADR 0016 4-2절). Keeps all items without loss or overlap.
 */
export function fromLegacyRoom(room: RoomState | undefined): RoomGrid {
  const cells: Record<string, GridCell> = {};
  const put = (id: unknown, cell: GridCell) => {
    if (typeof id === 'string' && !Object.hasOwn(cells, id)) {
      cells[id] = cell;
    }
  };
  if (room) {
    const furnitureCols = [0, 2, 4] as const;
    furnitureCols.forEach((col, i) => {
      put(room.furniture[i], { zone: 'floor', col, row: 0 });
    });
    const floorCols = [1, 3] as const;
    floorCols.forEach((col, i) => {
      put(room.floor[i], { zone: 'floor', col, row: 1 });
    });
    const wallCols = [1, 3] as const;
    wallCols.forEach((col, i) => {
      put(room.wall[i], { zone: 'wall', col, row: 0 });
    });
  }
  return {
    v: GRID_VERSION,
    ...(room?.bg ? { bg: room.bg } : {}),
    cells,
  };
}

/** Active grid for reading/rendering: prefers `roomGrid`, otherwise converts legacy `room`. */
export function currentGrid(progress: Progress): RoomGrid {
  return progress.roomGrid ?? fromLegacyRoom(progress.room);
}

/**
 * Resolves what the room really shows: owned items of a matching kind on valid, non-overlapping cells.
 * Unknown, unowned, or mismatched entries are omitted (D16).
 */
export function resolveGrid(progress: Progress, catalog: readonly DecorDef[]): ResolvedGrid {
  const grid = currentGrid(progress);
  const byId = new Map(catalog.map((d) => [d.id, d]));
  const fallback = catalog.find((d) => d.source.by === 'default' && d.kind === 'bg') ?? null;
  const bgDef = grid.bg === undefined ? undefined : byId.get(grid.bg);
  const bg = bgDef && bgDef.kind === 'bg' && ownsDecor(progress, bgDef) ? bgDef : fallback;

  const items: PlacedGridItem[] = [];
  const used = new Set<string>();
  for (const [id, cell] of Object.entries(grid.cells)) {
    const def = byId.get(id);
    if (!def) continue;
    const expectedZone = zoneOf(def.kind);
    if (expectedZone === null || cell.zone !== expectedZone) continue;
    if (!ownsDecor(progress, def) || !isValidCell(cell)) continue;
    const key = cellKey(cell);
    if (used.has(key)) continue;
    used.add(key);
    items.push({ def, cell });
  }
  return { bg, items };
}

/** Empty valid cells in `def`'s zone. Returns `[]` if `def` is newly placed and its zone is at cap. */
export function candidateCells(grid: RoomGrid, def: DecorDef): readonly GridCell[] {
  const zone = zoneOf(def.kind);
  if (zone === null) return [];
  const alreadyPlaced = Object.hasOwn(grid.cells, def.id);
  if (!alreadyPlaced && zoneCount(grid, zone) >= GRID_CAP[zone]) return [];

  const occupied = new Set(Object.values(grid.cells).map(cellKey));
  const { cols, rows } = GRID[zone];
  const result: GridCell[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell: GridCell = { zone, col, row };
      if (isValidCell(cell) && !occupied.has(cellKey(cell))) {
        result.push(cell);
      }
    }
  }
  return result;
}

/** Moves an already placed item to an empty valid cell in the same zone. */
export function moveItem(grid: RoomGrid, id: string, cell: GridCell): EditResult {
  if (!isValidCell(cell)) return { ok: false, reason: 'invalid' };
  const current = Object.hasOwn(grid.cells, id) ? grid.cells[id] : undefined;
  if (!current) return { ok: false, reason: 'invalid' };
  if (current.zone !== cell.zone) return { ok: false, reason: 'wrong-zone' };
  if (cellOccupant(grid, cell) !== undefined) return { ok: false, reason: 'occupied' };
  return { ok: true, grid: { ...grid, cells: { ...grid.cells, [id]: cell } } };
}

/** Places an item on `cell`, or moves it if already placed in the room. */
export function placeItem(grid: RoomGrid, def: DecorDef, cell: GridCell): EditResult {
  const zone = zoneOf(def.kind);
  if (zone === null) return { ok: false, reason: 'wrong-zone' };
  if (!isValidCell(cell)) return { ok: false, reason: 'invalid' };
  if (cell.zone !== zone) return { ok: false, reason: 'wrong-zone' };
  if (Object.hasOwn(grid.cells, def.id)) return moveItem(grid, def.id, cell);
  if (cellOccupant(grid, cell) !== undefined) return { ok: false, reason: 'occupied' };
  if (zoneCount(grid, zone) >= GRID_CAP[zone]) return { ok: false, reason: 'full' };
  return { ok: true, grid: { ...grid, cells: { ...grid.cells, [def.id]: cell } } };
}

/** Removes an item from the room grid; returns the same grid if it was not placed. */
export function removeItem(grid: RoomGrid, id: string): RoomGrid {
  if (!Object.hasOwn(grid.cells, id)) return grid;
  const rest = Object.fromEntries(Object.entries(grid.cells).filter(([key]) => key !== id));
  return { ...grid, cells: rest };
}

/** Sets the background; choosing the default cream room clears `bg`. */
export function setGridBackground(grid: RoomGrid, def: DecorDef): RoomGrid {
  if (def.kind !== 'bg') return grid;
  if (def.source.by === 'default') {
    return grid.bg === undefined ? grid : { v: grid.v, cells: grid.cells };
  }
  if (grid.bg === def.id) return grid;
  return { ...grid, bg: def.id };
}

/** First empty valid cell in `zone` (row 0→1, col 0→4), or null if full / none free. */
export function firstFreeCell(grid: RoomGrid, zone: Zone): GridCell | null {
  if (zoneCount(grid, zone) >= GRID_CAP[zone]) return null;
  const { cols, rows } = GRID[zone];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const cell: GridCell = { zone, col, row };
      if (isValidCell(cell) && cellOccupant(grid, cell) === undefined) return cell;
    }
  }
  return null;
}

const PRESET_CELLS: Readonly<Record<'furniture' | 'floor' | 'wall', readonly GridCell[]>> = {
  furniture: [
    { zone: 'floor', col: 0, row: 0 },
    { zone: 'floor', col: 2, row: 0 },
    { zone: 'floor', col: 4, row: 0 },
  ],
  floor: [
    { zone: 'floor', col: 1, row: 1 },
    { zone: 'floor', col: 3, row: 1 },
  ],
  wall: [
    { zone: 'wall', col: 1, row: 0 },
    { zone: 'wall', col: 3, row: 0 },
  ],
};

/**
 * Re-arranges currently placed items into the legacy migration preset cells (by catalog `order`),
 * overflowing extra items into `firstFreeCell`. Never clears the room or removes items; keeps `bg`.
 */
export function resetGrid(grid: RoomGrid, catalog: readonly DecorDef[]): RoomGrid {
  const byId = new Map(catalog.map((d) => [d.id, d]));
  const placedDefs: DecorDef[] = [];
  for (const id of Object.keys(grid.cells)) {
    const def = byId.get(id);
    if (def && zoneOf(def.kind) !== null) placedDefs.push(def);
  }
  placedDefs.sort((a, b) => a.order - b.order || a.id.localeCompare(b.id));

  const nextCells: Record<string, GridCell> = {};
  const overflow: DecorDef[] = [];

  for (const kind of ['furniture', 'floor', 'wall'] as const) {
    const group = placedDefs.filter((d) => d.kind === kind);
    const presets = PRESET_CELLS[kind];
    group.forEach((def, idx) => {
      const preset = presets[idx];
      if (preset) {
        nextCells[def.id] = preset;
      } else {
        overflow.push(def);
      }
    });
  }

  let nextGrid: RoomGrid = {
    v: GRID_VERSION,
    ...(grid.bg !== undefined ? { bg: grid.bg } : {}),
    cells: nextCells,
  };

  for (const def of overflow) {
    const zone = zoneOf(def.kind);
    if (zone === null) continue;
    const free = firstFreeCell(nextGrid, zone);
    if (!free) continue;
    nextGrid = { ...nextGrid, cells: { ...nextGrid.cells, [def.id]: free } };
  }

  return nextGrid;
}

/**
 * Places newly acquired room items into `currentGrid(progress)` using `firstFreeCell` + `placeItem`
 * (and `setGridBackground` for backgrounds). Used by "방에 놓기" on result/home cards (ADR 0016 4-4절).
 */
export function placeNewItemsInGrid(progress: Progress, defs: readonly DecorDef[]): RoomGrid {
  let next = currentGrid(progress);
  for (const def of defs) {
    if (!ownsDecor(progress, def)) continue;
    if (def.kind === 'bg') {
      next = setGridBackground(next, def);
      continue;
    }
    const zone = zoneOf(def.kind);
    if (zone === null || Object.hasOwn(next.cells, def.id)) continue;
    const free = firstFreeCell(next, zone);
    if (!free) continue;
    const res = placeItem(next, def, free);
    if (res.ok) next = res.grid;
  }
  return next;
}

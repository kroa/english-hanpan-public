import { describe, expect, it } from 'vitest';
import { BLOCKED_CELLS, GRID } from '../../lib/roomGrid';
import { FLOOR_AREA, MONGLE_CELL, ROOM_ASPECT, WALL_AREA } from './roomLayout';

describe('room grid layout', () => {
  it('keeps wall and floor areas inside the 4:3 room box without overlap', () => {
    for (const [name, area] of [
      ['wall', WALL_AREA],
      ['floor', FLOOR_AREA],
    ] as const) {
      expect(area.left, name).toBeGreaterThanOrEqual(0);
      expect(area.top, name).toBeGreaterThanOrEqual(0);
      expect(area.left + area.width, name).toBeLessThanOrEqual(100);
      expect(area.top + area.height, name).toBeLessThanOrEqual(100);
    }
    expect(WALL_AREA.top + WALL_AREA.height).toBeLessThan(FLOOR_AREA.top);
  });

  it('places Mongle on the blocked floor cell (col 2, row 1)', () => {
    expect(BLOCKED_CELLS).toContainEqual(MONGLE_CELL);
  });

  it('ensures 56px+ cell dimensions at mobile (358px) and tablet (560px) room widths', () => {
    const gap = 4;
    for (const boxW of [358, 560]) {
      const boxH = boxW / ROOM_ASPECT;
      const cellW = (boxW * (FLOOR_AREA.width / 100) - gap * (GRID.floor.cols - 1)) / GRID.floor.cols;
      const wallH = boxH * (WALL_AREA.height / 100);
      const floorH = (boxH * (FLOOR_AREA.height / 100) - gap) / GRID.floor.rows;
      expect(cellW).toBeGreaterThanOrEqual(56);
      expect(wallH).toBeGreaterThanOrEqual(56);
      expect(floorH).toBeGreaterThanOrEqual(56);
    }
  });
});

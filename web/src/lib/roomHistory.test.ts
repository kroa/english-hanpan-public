import { describe, expect, it } from 'vitest';
import type { RoomGrid } from './roomGrid';
import { pushHistory, undo, UNDO_MAX, type History } from './roomHistory';

const snap = (tag: string): RoomGrid => ({
  v: 1,
  cells: { [tag]: { zone: 'floor', col: 0, row: 0 } },
});

describe('roomHistory', () => {
  it('returns null when empty (0 steps)', () => {
    expect(undo([])).toBeNull();
  });

  it('pushes and undoes 1 step back to empty', () => {
    const s0: RoomGrid = { v: 1, cells: {} };
    const h = pushHistory([], s0);
    expect(h).toHaveLength(1);
    const u = undo(h);
    expect(u).toEqual({ grid: s0, history: [] });
    if (!u) return;
    expect(undo(u.history)).toBeNull();
  });

  it('keeps up to 10 steps and undoes all 10 in LIFO order', () => {
    let h: History = [];
    for (let i = 0; i < UNDO_MAX; i++) {
      h = pushHistory(h, snap(`item-${i}`));
    }
    expect(h).toHaveLength(10);

    for (let i = UNDO_MAX - 1; i >= 0; i--) {
      const res = undo(h);
      expect(res).not.toBeNull();
      if (!res) return;
      expect(res.grid).toEqual(snap(`item-${i}`));
      h = res.history;
    }
    expect(h).toEqual([]);
    expect(undo(h)).toBeNull();
  });

  it('drops the oldest snapshot on the 11th push, leaving steps 1..10', () => {
    let h: History = [];
    for (let i = 0; i < UNDO_MAX + 1; i++) {
      h = pushHistory(h, snap(`item-${i}`));
    }
    expect(h).toHaveLength(UNDO_MAX);

    const popped: string[] = [];
    while (h.length > 0) {
      const res = undo(h);
      if (!res) break;
      const key = Object.keys(res.grid.cells)[0];
      if (key !== undefined) popped.push(key);
      h = res.history;
    }
    expect(popped).toEqual(['item-10', 'item-9', 'item-8', 'item-7', 'item-6', 'item-5', 'item-4', 'item-3', 'item-2', 'item-1']);
  });
});

import { describe, expect, it } from 'vitest';
import {
  INK_MAX_POINTS,
  INK_MAX_POINTS_PER_STROKE,
  INK_MIN_LENGTH_PER_WORD,
  INK_UNDO_MAX,
  emptyInk,
  hasEnoughInk,
  hitTest,
  inkAmount,
  inkReducer,
  thinPoints,
  type InkAction,
} from './ink';
import type { InkPoint, InkState, Stroke } from './types';

const line = (x0: number, y: number, x1: number, n = 2): InkPoint[] => Array.from({ length: n }, (_, i) => ({ x: x0 + ((x1 - x0) * i) / (n - 1), y }));
const run = (actions: InkAction[], state: InkState = emptyInk()) => actions.reduce(inkReducer, state);
const add = (points: InkPoint[]): InkAction => ({ type: 'add', points });
/** Horizontal strokes of the given lengths. */
const strokes = (...lengths: number[]): Stroke[] => lengths.map((len, i) => ({ id: i + 1, points: line(0, i * 10, len) }));

describe('inkReducer', () => {
  it('adds strokes with new ids; an empty or broken stroke is not added', () => {
    let s = run([add(line(0, 0, 100)), add(line(0, 50, 80))]);
    expect(s.strokes.map((x) => x.id)).toEqual([1, 2]);
    expect(s.nextId).toBe(3);
    const same = run([add([]), add([{ x: Number.NaN, y: 0 }]), add([{ x: 1, y: Number.POSITIVE_INFINITY }])], s);
    expect(same).toBe(s);
    s = run([add([{ x: 5, y: 5 }])], s); // a single tap is a dot
    expect(s.strokes).toHaveLength(3);
  });

  it('erase removes the touched strokes; clear removes all; undo goes back one step each', () => {
    let s = run([add(line(0, 0, 100)), add(line(0, 50, 100)), add(line(0, 90, 100))]);
    s = run([{ type: 'erase', ids: [2] }], s);
    expect(s.strokes.map((x) => x.id)).toEqual([1, 3]);
    s = run([{ type: 'clear' }], s);
    expect(s.strokes).toEqual([]);
    s = run([{ type: 'undo' }], s);
    expect(s.strokes.map((x) => x.id)).toEqual([1, 3]);
    s = run([{ type: 'undo' }], s);
    expect(s.strokes.map((x) => x.id)).toEqual([1, 2, 3]);
    s = run([{ type: 'undo' }, { type: 'undo' }, { type: 'undo' }], s);
    expect(s.strokes).toEqual([]);
    expect(run([{ type: 'undo' }], s)).toBe(s); // nothing left to undo
    // a new stroke after undo keeps a fresh id
    expect(run([add(line(0, 0, 10))], s).strokes[0]?.id).toBe(4);
  });

  it('erase of nothing and clear of an empty notebook add no undo step', () => {
    const s = run([add(line(0, 0, 100))]);
    expect(run([{ type: 'erase', ids: [99] }], s)).toBe(s);
    expect(run([{ type: 'clear' }])).toEqual(emptyInk());
  });

  it(`undo keeps at most ${String(INK_UNDO_MAX)} steps (boundary 30 / 31)`, () => {
    const many = (n: number) => run(Array.from({ length: n }, (_, i) => add(line(0, i, 10))));
    expect(many(30).history).toHaveLength(30);
    const s = many(31);
    expect(s.history).toHaveLength(30);
    const undone = run(Array.from({ length: 31 }, () => ({ type: 'undo' }) as const), s);
    expect(undone.strokes).toHaveLength(1); // the oldest step fell off: the first stroke stays
  });

  it('a stroke over the point limits is refused and marks the notebook full; the next change clears the mark', () => {
    const ok = run([add(line(0, 0, 100, INK_MAX_POINTS_PER_STROKE))]);
    expect(ok.strokes).toHaveLength(1);
    const tooLong = run([add(line(0, 0, 100, INK_MAX_POINTS_PER_STROKE + 1))]);
    expect(tooLong.strokes).toHaveLength(0);
    expect(tooLong.full).toBe(true);
    // total: 10 strokes of 2000 points = 20000 exactly; one more point is refused
    const full = run(Array.from({ length: INK_MAX_POINTS / INK_MAX_POINTS_PER_STROKE }, (_, i) => add(line(0, i, 100, INK_MAX_POINTS_PER_STROKE))));
    expect(full.strokes).toHaveLength(10);
    expect(full.full).toBe(false);
    const over = run([add([{ x: 1, y: 1 }])], full);
    expect(over.strokes).toHaveLength(10);
    expect(over.full).toBe(true);
    expect(run([add([{ x: 1, y: 1 }])], over)).toBe(over);
    const erased = run([{ type: 'erase', ids: [1] }], over);
    expect(erased.full).toBe(false);
  });
});

describe('hitTest', () => {
  const s: Stroke[] = [
    { id: 1, points: line(0, 0, 100) },
    { id: 2, points: [{ x: 500, y: 500 }] },
  ];
  it('finds strokes within the radius of a segment or a dot', () => {
    expect(hitTest(s, { x: 50, y: 10 }, 10)).toEqual([1]);
    expect(hitTest(s, { x: 50, y: 10.1 }, 10)).toEqual([]);
    expect(hitTest(s, { x: 506, y: 508 }, 10)).toEqual([2]);
    expect(hitTest(s, { x: 120, y: 0 }, 10)).toEqual([]);
    expect(hitTest([{ id: 3, points: [] }], { x: 0, y: 0 }, 10)).toEqual([]);
  });
});

describe('thinPoints', () => {
  it('drops points closer than the gap, keeps the first and the last', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 0.5, y: 0 },
      { x: 1, y: 0 },
      { x: 1.4, y: 0 },
    ];
    expect(thinPoints(pts, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 1.4, y: 0 },
    ]);
    expect(thinPoints([], 1)).toEqual([]);
    expect(thinPoints([{ x: 3, y: 3 }], 1)).toEqual([{ x: 3, y: 3 }]);
  });
});

describe('inkAmount and hasEnoughInk (ADR 0018 5절)', () => {
  it('counts strokes and their length', () => {
    expect(inkAmount([])).toEqual({ strokeCount: 0, length: 0 });
    expect(inkAmount(strokes(30, 40))).toEqual({ strokeCount: 2, length: 70 });
    expect(inkAmount([{ id: 1, points: [{ x: 0, y: 0 }, { x: 3, y: 4 }] }]).length).toBe(5);
  });

  it(`needs strokes >= words and length >= words x ${String(INK_MIN_LENGTH_PER_WORD)}`, () => {
    expect(INK_MIN_LENGTH_PER_WORD).toBe(60);
    // 3 words: 3 strokes, 180 long = exactly the boundary -> enough
    expect(hasEnoughInk(strokes(60, 60, 60), 3)).toBe(true);
    // boundary - 1
    expect(hasEnoughInk(strokes(60, 60, 59), 3)).toBe(false);
    // only the stroke count is short
    expect(hasEnoughInk(strokes(300, 300), 3)).toBe(false);
    // only the length is short
    expect(hasEnoughInk(strokes(10, 10, 10, 10, 10), 3)).toBe(false);
    // nothing written
    expect(hasEnoughInk([], 3)).toBe(false);
    expect(hasEnoughInk([], 0)).toBe(false); // at least one word is always asked
  });

  it('erased strokes do not count', () => {
    let s = run([add(line(0, 0, 60)), add(line(0, 20, 60)), add(line(0, 40, 60))]);
    expect(hasEnoughInk(s.strokes, 3)).toBe(true);
    s = run([{ type: 'erase', ids: [2] }], s);
    expect(hasEnoughInk(s.strokes, 3)).toBe(false);
  });
});

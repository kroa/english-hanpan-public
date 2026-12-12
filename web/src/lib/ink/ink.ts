/**
 * Stroke list logic (ADR 0018 1·3·5절): add, erase, clear, undo, hit test, point thinning and "is there enough writing".
 * Pure: no DOM, no React. Nothing here serialises a stroke.
 */
import type { InkPoint, InkState, Stroke } from './types';

/** Limits (ADR 0018 3절): points per stroke, points in all, undo steps. */
export const INK_MAX_POINTS_PER_STROKE = 2000;
export const INK_MAX_POINTS = 20000;
export const INK_UNDO_MAX = 30;

/** Minimum writing per word (virtual units, width 1000): a hypothesis, tuned after child tests (ADR 0018 5절). */
export const INK_MIN_LENGTH_PER_WORD = 60;

export type InkAction =
  | { readonly type: 'add'; readonly points: readonly InkPoint[] }
  /** Eraser: the strokes it touched (see hitTest). */
  | { readonly type: 'erase'; readonly ids: readonly number[] }
  | { readonly type: 'clear' }
  | { readonly type: 'undo' };

export function emptyInk(): InkState {
  return { strokes: [], history: [], nextId: 1, full: false };
}

const pointCount = (strokes: readonly Stroke[]) => strokes.reduce((n, s) => n + s.points.length, 0);
const finite = (p: InkPoint) => Number.isFinite(p.x) && Number.isFinite(p.y);

function change(state: InkState, strokes: readonly Stroke[], nextId = state.nextId): InkState {
  return { strokes, history: [...state.history, state.strokes].slice(-INK_UNDO_MAX), nextId, full: false };
}

/** Invalid or empty actions return the same state (no history step). */
export function inkReducer(state: InkState, action: InkAction): InkState {
  switch (action.type) {
    case 'add': {
      const points = action.points.filter(finite).map((p) => ({ x: p.x, y: p.y }));
      if (points.length === 0) return state;
      if (points.length > INK_MAX_POINTS_PER_STROKE || pointCount(state.strokes) + points.length > INK_MAX_POINTS) {
        return state.full ? state : { ...state, full: true };
      }
      return change(state, [...state.strokes, { id: state.nextId, points }], state.nextId + 1);
    }
    case 'erase': {
      const strokes = state.strokes.filter((s) => !action.ids.includes(s.id));
      return strokes.length === state.strokes.length ? state : change(state, strokes);
    }
    case 'clear':
      return state.strokes.length === 0 ? state : change(state, []);
    case 'undo': {
      const previous = state.history.at(-1);
      if (previous === undefined) return state;
      return { strokes: previous, history: state.history.slice(0, -1), nextId: state.nextId, full: false };
    }
  }
}

function distanceToSegment(p: InkPoint, a: InkPoint, b: InkPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Ids of the strokes that pass within `radius` of `point` (the eraser). */
export function hitTest(strokes: readonly Stroke[], point: InkPoint, radius: number): number[] {
  return strokes
    .filter((s) => {
      const [first] = s.points;
      if (!first) return false;
      if (s.points.length === 1) return Math.hypot(point.x - first.x, point.y - first.y) <= radius;
      return s.points.some((a, i) => {
        const b = s.points[i + 1];
        return b !== undefined && distanceToSegment(point, a, b) <= radius;
      });
    })
    .map((s) => s.id);
}

/** Drops points closer than `minGap` to the last kept one (the last point is always kept, so the line ends where the pen left). */
export function thinPoints(points: readonly InkPoint[], minGap: number): InkPoint[] {
  const kept: InkPoint[] = [];
  for (const [i, p] of points.entries()) {
    const last = kept.at(-1);
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= minGap) kept.push(p);
    else if (i === points.length - 1) kept[kept.length - 1] = p;
  }
  return kept;
}

export interface InkAmount {
  readonly strokeCount: number;
  /** Sum of the polyline lengths, virtual units. */
  readonly length: number;
}

export function inkAmount(strokes: readonly Stroke[]): InkAmount {
  let length = 0;
  for (const s of strokes) {
    for (let i = 1; i < s.points.length; i += 1) {
      const a = s.points[i - 1];
      const b = s.points[i];
      if (a && b) length += Math.hypot(b.x - a.x, b.y - a.y);
    }
  }
  return { strokeCount: strokes.length, length };
}

/**
 * Enough writing to open the answer (ADR 0018 5절): at least one stroke per word and INK_MIN_LENGTH_PER_WORD per word.
 * Erased strokes are not in the list, so they never count.
 */
export function hasEnoughInk(strokes: readonly Stroke[], wordCount: number): boolean {
  const words = Math.max(1, Math.floor(wordCount));
  const { strokeCount, length } = inkAmount(strokes);
  return strokeCount >= words && length >= words * INK_MIN_LENGTH_PER_WORD;
}

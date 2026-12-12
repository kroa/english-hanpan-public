/**
 * In-memory undo stack for room grid editing (ADR 0016 4-5절). Pure, never persisted.
 */
import type { RoomGrid } from './roomGrid';

export const UNDO_MAX = 10;

export type History = readonly RoomGrid[];

/** Records `before` on the undo stack, keeping at most `UNDO_MAX` recent snapshots. */
export function pushHistory(history: History, before: RoomGrid): History {
  return [...history, before].slice(-UNDO_MAX);
}

/** Pops the most recent snapshot, or returns `null` when the stack is empty. */
export function undo(history: History): { readonly grid: RoomGrid; readonly history: History } | null {
  const grid = history.at(-1);
  if (grid === undefined) return null;
  return { grid, history: history.slice(0, -1) };
}

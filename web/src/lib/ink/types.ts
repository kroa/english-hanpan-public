/**
 * Handwriting strokes (ADR 0018 1·3절). Pure types and constants. A stroke lives in memory only, in the dictation screen's
 * reducer: it is never stored, sent, logged or turned into an image (ADR 0018 4절, inkIsolation.test.ts).
 */

/** Width of the notebook's virtual space. Points are stored in these units, so a resize or rotation keeps the writing. */
export const INK_WIDTH = 1000;

/** One point in virtual units (x 0..INK_WIDTH, y 0..notebook height). */
export interface InkPoint {
  readonly x: number;
  readonly y: number;
}

/** One pen-down to pen-up line. */
export interface Stroke {
  readonly id: number;
  readonly points: readonly InkPoint[];
}

export interface InkState {
  readonly strokes: readonly Stroke[];
  /** Earlier stroke lists for undo, oldest first (at most INK_UNDO_MAX). */
  readonly history: readonly (readonly Stroke[])[];
  readonly nextId: number;
  /** The last stroke was refused because the limits were reached ("지우고 작게 써 볼까?"). */
  readonly full: boolean;
}

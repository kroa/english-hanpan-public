/**
 * The keyboard alternative of sentence dictation (ADR 0018 9절, sentence-dictation-v2.md 3-6절): the typed sentence sits on the
 * same 4-line notebook, word by word. Pure: virtual units (width INK_WIDTH), no DOM. Nothing here is stored.
 */
import { notebookHeightFor, type NotebookLayout, type NotebookSize } from './guide';
import { INK_WIDTH } from './types';

/** One set of lines when typing: smaller than handwriting (a typed letter needs less room), so the keyboard fits under it. */
export const TYPING_LINE_HEIGHT: Readonly<Record<NotebookSize, number>> = { compact: 176, wide: 150 };
/** One typed letter's width, as a share of a set (the round display font is narrower than the handwriting cell). */
export const TYPED_CELL = 0.2;
/** Space above the first set and below the last (less than handwriting: the keyboard needs the room). */
export const TYPING_PAD = 0.12;
/** An empty word is drawn as a blank of this many letter cells. */
export const BLANK_LETTERS = 2.4;
/** Space between two words, in letter cells. */
export const WORD_GAP = 1.2;

/** A notebook with no writing help (the keyboard mode never shows boxes or dots: the slots are the help). */
export function typingLayout(size: NotebookSize, lines = 1): NotebookLayout {
  const lineHeight = TYPING_LINE_HEIGHT[size];
  const base = { size, lineHeight, lines, pad: lineHeight * TYPING_PAD, letter: lineHeight * TYPED_CELL };
  return { ...base, height: notebookHeightFor(base, lines), guide: { kind: 'none', words: 0 }, spans: [] };
}

export interface TypedSlot {
  readonly word: number;
  readonly line: number;
  readonly x0: number;
  readonly x1: number;
  readonly empty: boolean;
}

export interface TypedLetter {
  readonly ch: string;
  readonly x: number;
  readonly line: number;
  readonly word: number;
}

export interface TypedPlacement {
  readonly letters: readonly TypedLetter[];
  readonly slots: readonly TypedSlot[];
  /** Sets the words reach (at least 1). */
  readonly lines: number;
}

/**
 * `measured[i]`: the drawn width of word i in view units (the screen measures its text); otherwise letters x the cell.
 * Word slots flow left to right and wrap whole words (a word longer than a line takes the line and is squeezed by the view).
 * `tail` is printed after the last word (grades 3~5: the end mark the child does not type).
 */
export function placeTyped(
  layout: Pick<NotebookLayout, 'letter'>,
  slots: readonly string[],
  tail = '',
  width: number = INK_WIDTH,
  measured: readonly (number | undefined)[] = [],
): TypedPlacement {
  const cell = layout.letter;
  const letters: TypedLetter[] = [];
  const placed: TypedSlot[] = [];
  let x = 0;
  let line = 0;
  slots.forEach((text, word) => {
    // A measured width (the real text on screen) when there is one, so the gaps between words are all the same.
    const own = text === '' ? BLANK_LETTERS * cell : (measured[word] ?? text.length * cell);
    const w = own + (word === slots.length - 1 ? tail.length * cell : 0);
    if (x > 0 && x + w > width) {
      line += 1;
      x = 0;
    }
    const x1 = x + own;
    placed.push({ word, line, x0: x, x1, empty: text === '' });
    for (let i = 0; i < text.length; i += 1) letters.push({ ch: text.charAt(i), x: x + i * cell, line, word });
    if (word === slots.length - 1) {
      for (let i = 0; i < tail.length; i += 1) letters.push({ ch: tail.charAt(i), x: x1 + i * cell, line, word: -1 });
    }
    x += w + WORD_GAP * cell;
  });
  return { letters, slots: placed, lines: line + 1 };
}

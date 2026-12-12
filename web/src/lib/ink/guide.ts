/**
 * Writing help on the notebook (dictation-game.md 2절, ADR 0018 7절). It shows the sentence's structure (how many words,
 * where) and never its spelling: the only letters ever given are first letters (grade 1 every word, grade 2 the `spell`
 * word). Pure.
 */
import type { DictationSentence } from '../../data/dictationSchema';
import type { Grade } from '../grade';
import { INK_WIDTH, type Stroke } from './types';

export type WritingGuide =
  /** Grades 1~4: one dotted box per word; `hints[i]` is a faint first letter or null (grade 4: always null). */
  | { readonly kind: 'boxes'; readonly words: number; readonly hints: readonly (string | null)[] }
  /** Grade 5: small dots on the lines, one per word. */
  | { readonly kind: 'dots'; readonly words: number }
  /** Grade 6: nothing on the paper (the bubble says "N단어"). */
  | { readonly kind: 'count'; readonly n: number }
  /** The keyboard notebook: no help on the paper. */
  | { readonly kind: 'none'; readonly words: number };

/** Ruled 4-line sets per grade (dictation-game.md 2절 table). Grades 1~3 add lines when their boxes need them. */
export const NOTEBOOK_LINES: Readonly<Record<Grade, number>> = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3 };

/**
 * Phone or tablet notebook (sentence-dictation-v2.md 2절: set height 100/88px on a phone, 124/104px on a tablet). Chosen
 * once per writing from the viewport width, then fixed: a rotation rescales the same layout and keeps the writing.
 */
export type NotebookSize = 'compact' | 'wide';
export const NOTEBOOK_WIDE_MIN_VIEWPORT = 700;

export function notebookSizeFor(viewportWidth: number): NotebookSize {
  return viewportWidth >= NOTEBOOK_WIDE_MIN_VIEWPORT ? 'wide' : 'compact';
}

/**
 * Height of one 4-line set in virtual units (width 1000), from the mockup ratio: set height / writing width
 * (phone 331px wide: 100px boxed, 88px plain; tablet 645px wide: 124px, 104px). Grades 1~2 (boxes) write biggest.
 */
export const LINE_HEIGHT: Readonly<Record<NotebookSize, { readonly boxed: number; readonly plain: number }>> = {
  compact: { boxed: 300, plain: 266 },
  wide: { boxed: 192, plain: 161 },
};

/**
 * Tablet, grades 5~6 (3 sets, no help on the paper): taller sets so the notebook fills the paper instead of leaving the lower
 * ~40% empty (디자인 재검수 2026-12-06). Phones and grades 1~4 keep LINE_HEIGHT.
 */
export const WIDE_TALL_PLAIN = 240;

/** The four rules of a set, as a share of its height: top, dotted middle, blush base line, bottom. */
export const RULES = { top: 0.12, mid: 0.38, base: 0.64, bottom: 0.9 } as const;
/** One letter cell = this share of the set height (mockup `metrics`: H x 0.288). */
export const LETTER_CELL = 0.288;
/** Space above the first set and below the last one, as a share of the set height (room for tall letters). */
export const NOTEBOOK_PAD = 0.3;
/** Extra box width over its letters (14px) and the gap between boxes (10px), virtual units. */
export const BOX_EXTRA: Readonly<Record<NotebookSize, number>> = { compact: 42, wide: 22 };
export const BOX_GAP: Readonly<Record<NotebookSize, number>> = { compact: 30, wide: 16 };
/** Boxes are sized for the longest word, but never under this many letters (mockup: 5). */
export const BOX_MIN_LETTERS = 5;

const first = (word: string | undefined): string | null => (word === undefined || word === '' ? null : word.slice(0, 1));

export function writingGuide(grade: Grade, sentence: Pick<DictationSentence, 'words' | 'spell'>): WritingGuide {
  const words = sentence.words.length;
  if (grade === 6) return { kind: 'count', n: words };
  if (grade === 5) return { kind: 'dots', words };
  const hints = sentence.words.map((w, i) => {
    if (grade === 1) return first(w);
    if (grade <= 3 && i === sentence.spell?.index) return first(w);
    return null;
  });
  return { kind: 'boxes', words, hints };
}

/** A dotted box (grades 1~4) or a dot (grade 5: x0 = x1, on the bottom rule), virtual units. */
export interface GuideSpan {
  readonly line: number;
  readonly x0: number;
  readonly x1: number;
}

export interface NotebookLayout {
  readonly size: NotebookSize;
  /** One 4-line set, virtual units. */
  readonly lineHeight: number;
  readonly lines: number;
  /** Space above the first set (and below the last). */
  readonly pad: number;
  /** Virtual height of the whole notebook (its width is INK_WIDTH). */
  readonly height: number;
  /** Letter cell width (faint first letters and the printed answer). */
  readonly letter: number;
  readonly guide: WritingGuide;
  readonly spans: readonly GuideSpan[];
}

/** Top of set `line`. */
export function lineTop(layout: Pick<NotebookLayout, 'pad' | 'lineHeight'>, line: number): number {
  return layout.pad + line * layout.lineHeight;
}

/** Height of a notebook with `lines` sets. */
export function notebookHeightFor(layout: Pick<NotebookLayout, 'pad' | 'lineHeight'>, lines: number): number {
  return 2 * layout.pad + Math.max(1, lines) * layout.lineHeight;
}

/** The words with the sentence's end mark on the last one, as they are written. */
export function writtenTokens(sentence: Pick<DictationSentence, 'words' | 'end'>): string[] {
  return sentence.words.map((w, i) => (i === sentence.words.length - 1 ? `${w}${sentence.end}` : w));
}

/**
 * Where everything goes on the writing notebook. Grades 1~2: equal boxes, as many per line as fit, and more lines when
 * they do not (dictation-game.md 2절: "폭에 따라 1~2줄"). Grade 3: the same boxes on at least 2 lines. Grade 4: one dot per
 * word, evenly across the first line. Grades 5~6: nothing. Pure.
 */
export function notebookLayout(grade: Grade, sentence: Pick<DictationSentence, 'words' | 'end' | 'spell'>, size: NotebookSize): NotebookLayout {
  const guide = writingGuide(grade, sentence);
  const lineHeight = grade <= 2 ? LINE_HEIGHT[size].boxed : grade >= 5 && size === 'wide' ? WIDE_TALL_PLAIN : LINE_HEIGHT[size].plain;
  const letter = lineHeight * LETTER_CELL;
  const pad = lineHeight * NOTEBOOK_PAD;
  let lines = NOTEBOOK_LINES[grade];
  let spans: GuideSpan[] = [];
  if (guide.kind === 'boxes' && guide.words > 0) {
    const gap = BOX_GAP[size];
    const longest = Math.max(BOX_MIN_LETTERS, ...writtenTokens(sentence).map((t) => t.length));
    // At least two boxes fit on a line; a long word squeezes its letters instead of taking a line alone.
    const width = Math.min(longest * letter + BOX_EXTRA[size], (INK_WIDTH - gap) / 2);
    const perLine = Math.max(1, Math.floor((INK_WIDTH + gap) / (width + gap)));
    spans = Array.from({ length: guide.words }, (_, i) => {
      const x0 = (i % perLine) * (width + gap);
      return { line: Math.floor(i / perLine), x0, x1: x0 + width };
    });
    lines = Math.max(lines, Math.ceil(guide.words / perLine));
  } else if (guide.kind === 'dots' && guide.words > 0) {
    // Grade 5: dots spread over 3 lines, ceil(words / 3) per line, evenly across each line.
    const perLine = Math.ceil(guide.words / 3);
    const step = INK_WIDTH / perLine;
    spans = Array.from({ length: guide.words }, (_, i) => {
      const x = step * ((i % perLine) + 0.5);
      return { line: Math.floor(i / perLine), x0: x, x1: x };
    });
    lines = Math.max(lines, Math.ceil(guide.words / perLine));
  }
  const layout = { size, lineHeight, lines, pad, letter, guide, spans };
  return { ...layout, height: notebookHeightFor(layout, lines) };
}

/** One printed answer letter (comparison and copy screens). `x` is the left of its cell, virtual units. */
export interface PlacedLetter {
  readonly ch: string;
  readonly x: number;
  readonly cell: number;
  readonly line: number;
  readonly word: number;
  /** First letter of the sentence or its end mark (grade 6 highlights them). */
  readonly edge: boolean;
}

/** Left padding of a word inside its box (9px in the mockup). */
const BOX_INSET = 0.09;

/**
 * The answer laid out letter by letter: in the writing boxes (grades 1~3, so the answer sits where the child wrote), else
 * flowing across `width` with a word gap, wrapping as needed. Returns the letters and how many sets they use (only those
 * the answer needs: the comparison shows no empty sets).
 */
export function placeAnswer(
  layout: NotebookLayout,
  sentence: Pick<DictationSentence, 'words' | 'end'>,
  width: number = INK_WIDTH,
): { letters: PlacedLetter[]; lines: number } {
  const tokens = writtenTokens(sentence);
  const letters: PlacedLetter[] = [];
  const lastWord = tokens.length - 1;
  const push = (token: string, word: number, x0: number, cell: number, line: number) => {
    // Sentence words are plain ASCII letters and marks (validateDictation), so one char is one letter.
    for (let i = 0; i < token.length; i += 1) {
      const ch = token.charAt(i);
      const edge = (word === 0 && i === 0) || (word === lastWord && i === token.length - 1 && /[.?!]/.test(ch));
      letters.push({ ch, x: x0 + i * cell, cell, line, word, edge });
    }
  };
  if (layout.guide.kind === 'boxes' && layout.spans.length === tokens.length) {
    tokens.forEach((token, word) => {
      const span = layout.spans[word];
      if (!span) return;
      const inset = layout.lineHeight * BOX_INSET;
      const cell = Math.min(layout.letter, (span.x1 - span.x0 - 2 * inset) / Math.max(1, token.length));
      push(token, word, span.x0 + inset, cell, span.line);
    });
    return { letters, lines: layout.lines };
  }
  const gap = layout.letter * 0.75;
  let x = 0;
  let line = 0;
  tokens.forEach((token, word) => {
    const w = token.length * layout.letter;
    if (x > 0 && x + w > width) {
      line += 1;
      x = 0;
    }
    push(token, word, x, layout.letter, line);
    x += w + gap;
  });
  return { letters, lines: line + 1 };
}

/** How many sets the writing reaches (at least 1): the comparison shows only those. */
export function inkLines(layout: NotebookLayout, strokes: readonly Stroke[]): number {
  let last = 0;
  for (const s of strokes) {
    for (const p of s.points) {
      const line = Math.floor((p.y - layout.pad) / layout.lineHeight);
      if (line > last) last = line;
    }
  }
  return Math.min(Math.max(1, last + 1), Math.max(1, layout.lines));
}

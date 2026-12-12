import { describe, expect, it } from 'vitest';
import { GRADES } from '../grade';
import {
  BOX_EXTRA,
  LETTER_CELL,
  LINE_HEIGHT,
  NOTEBOOK_LINES,
  WIDE_TALL_PLAIN,
  inkLines,
  lineTop,
  notebookLayout,
  notebookSizeFor,
  placeAnswer,
  writingGuide,
} from './guide';
import { INK_WIDTH } from './types';

const s = (words: string[], spell?: number) => ({ words, ...(spell === undefined ? {} : { spell: { index: spell } }) });

describe('writingGuide (dictation-game.md 2절)', () => {
  it('grade 1: a box per word, every first letter faint', () => {
    expect(writingGuide(1, s(['I', 'like', 'cats'], 2))).toEqual({ kind: 'boxes', words: 3, hints: ['I', 'l', 'c'] });
  });

  it('grade 2: boxes, only the spell word has its first letter; no spell = no letter', () => {
    expect(writingGuide(2, s(['I', 'have', 'a', 'ball'], 3))).toEqual({ kind: 'boxes', words: 4, hints: [null, null, null, 'b'] });
    expect(writingGuide(2, s(['I', 'have', 'a', 'ball']))).toEqual({ kind: 'boxes', words: 4, hints: [null, null, null, null] });
  });

  it('grade 3: boxes, only the spell word has its first letter (the grade 2 rule); no spell = no letter', () => {
    expect(writingGuide(3, s(['The', 'dog', 'is', 'big'], 3))).toEqual({ kind: 'boxes', words: 4, hints: [null, null, null, 'b'] });
    expect(writingGuide(3, s(['The', 'dog', 'is', 'big']))).toEqual({ kind: 'boxes', words: 4, hints: [null, null, null, null] });
    const g = writingGuide(3, s(['The', 'dog', 'is', 'big'], 1));
    const hints = g.kind === 'boxes' ? g.hints : [];
    expect(hints.filter((h) => h !== null)).toEqual(['d']);
  });

  it('grade 4: boxes with no letter at all, even with a spell index', () => {
    expect(writingGuide(4, s(['The', 'dog', 'is', 'very', 'big'], 4))).toEqual({ kind: 'boxes', words: 5, hints: [null, null, null, null, null] });
  });

  it('grade 5: one dot per word; grade 6: only the count', () => {
    expect(writingGuide(5, s(['She', 'goes', 'to', 'school']))).toEqual({ kind: 'dots', words: 4 });
    expect(writingGuide(6, s(['Can', 'you', 'help', 'me,', 'please']))).toEqual({ kind: 'count', n: 5 });
    expect(Object.keys(writingGuide(6, s(['Can', 'you', 'help']))).sort()).toEqual(['kind', 'n']);
  });

  it('never gives more than a first letter, in any grade', () => {
    const sentence = s(['Elephants', 'drink', 'water', 'slowly'], 2);
    for (const grade of GRADES) {
      const g = writingGuide(grade, sentence);
      const letters = g.kind === 'boxes' ? g.hints.filter((h) => h !== null) : [];
      expect(letters.every((h) => h.length === 1)).toBe(true);
      expect(letters.join('')).not.toMatch(/Elephants|drink|water|slowly/);
      expect(letters.length).toBe(grade === 1 ? 4 : grade <= 3 ? 1 : 0);
    }
  });
});

describe('notebookLayout (sentence-dictation-v2.md 2절·9절)', () => {
  const t = (words: string[], end: '.' | '?' | '!' = '.', spell?: number) => ({ ...s(words, spell), end });

  it('set heights keep the mockup ratio (height / writing width)', () => {
    expect(LINE_HEIGHT.compact.boxed / INK_WIDTH).toBeCloseTo(100 / 331, 2);
    expect(LINE_HEIGHT.compact.plain / INK_WIDTH).toBeCloseTo(88 / 331, 2);
    expect(LINE_HEIGHT.wide.boxed / INK_WIDTH).toBeCloseTo(124 / 645, 2);
    expect(LINE_HEIGHT.wide.plain / INK_WIDTH).toBeCloseTo(104 / 645, 2);
  });

  it('picks the tablet notebook from 700px', () => {
    expect(notebookSizeFor(390)).toBe('compact');
    expect(notebookSizeFor(699)).toBe('compact');
    expect(notebookSizeFor(700)).toBe('wide');
    expect(notebookSizeFor(820)).toBe('wide');
  });

  it('grade 1 phone: two equal boxes per line, so 3 words take 2 lines; tablet: 1 line', () => {
    const phone = notebookLayout(1, t(['I', 'like', 'cats']), 'compact');
    expect(phone.lines).toBe(2);
    expect(phone.spans.map((b) => b.line)).toEqual([0, 0, 1]);
    const widths = phone.spans.map((b) => b.x1 - b.x0);
    expect(new Set(widths.map((w) => w.toFixed(6))).size).toBe(1);
    expect(widths[0]).toBeCloseTo(5 * LINE_HEIGHT.compact.boxed * LETTER_CELL + BOX_EXTRA.compact);
    const tablet = notebookLayout(1, t(['I', 'like', 'cats']), 'wide');
    expect(tablet.lines).toBe(1);
    expect(tablet.spans.map((b) => b.line)).toEqual([0, 0, 0]);
  });

  it('grade 2 with 4 words takes 2 lines on both sizes; every box stays inside the width and boxes never overlap', () => {
    for (const size of ['compact', 'wide'] as const) {
      const l = notebookLayout(2, t(['I', 'have', 'a', 'ball'], '.', 3), size);
      expect(l.lines).toBe(2);
      for (const b of l.spans) {
        expect(b.x0).toBeGreaterThanOrEqual(0);
        expect(b.x1).toBeLessThanOrEqual(INK_WIDTH);
        expect(b.line).toBeLessThan(l.lines);
      }
      for (const [i, b] of l.spans.entries()) {
        const n = l.spans[i + 1];
        if (n?.line === b.line) expect(n.x0).toBeGreaterThan(b.x1);
      }
    }
  });

  it('a long word widens every box but two still fit on a line (3학년 backpack.)', () => {
    const l = notebookLayout(3, t(['I', 'have', 'a', 'backpack']), 'compact');
    expect(l.spans.filter((b) => b.line === 0)).toHaveLength(2);
    expect(l.lines).toBe(2);
    const { letters } = placeAnswer(l, t(['I', 'have', 'a', 'backpack']));
    const span = l.spans[3];
    for (const c of letters.filter((x) => x.word === 3)) {
      expect(c.x).toBeGreaterThanOrEqual(span?.x0 ?? 0);
      expect(c.x + c.cell).toBeLessThanOrEqual(span?.x1 ?? 0);
    }
  });

  it('line sets: grades 3~4 at least two, 5~6 three; grade 5 dots spread over the lines; grade 6 nothing', () => {
    expect(NOTEBOOK_LINES).toEqual({ 1: 1, 2: 1, 3: 2, 4: 2, 5: 3, 6: 3 });
    const g5 = notebookLayout(5, t(['She', 'goes', 'to', 'school', 'by', 'bus']), 'compact');
    expect(g5.lines).toBe(3);
    expect(g5.spans.map((d) => d.line)).toEqual([0, 0, 1, 1, 2, 2]);
    expect(g5.spans.map((d) => d.x0)).toEqual([250, 750, 250, 750, 250, 750]);
    expect(g5.spans.every((d) => d.x0 === d.x1)).toBe(true);
    const g4 = notebookLayout(4, t(['The', 'dog', 'is', 'very', 'big']), 'compact');
    expect(g4.lines).toBe(3);
    expect(g4.spans.map((d) => d.line)).toEqual([0, 0, 1, 1, 2]);
    expect(notebookLayout(4, t(['The', 'dog', 'is', 'big']), 'compact').lines).toBe(2);
    // 3~6 grades: a set is at least 80px on a 390px phone (331px writing width)
    for (const grade of [3, 4, 5, 6] as const) {
      expect((notebookLayout(grade, t(['I', 'like', 'cats']), 'compact').lineHeight / INK_WIDTH) * 331).toBeGreaterThanOrEqual(80);
    }
    const g6 = notebookLayout(6, t(['Can', 'you', 'help', 'me,', 'please'], '?'), 'wide');
    expect(g6.lines).toBe(3);
    expect(g6.spans).toEqual([]);
    expect(g6.height).toBeCloseTo(2 * g6.pad + 3 * g6.lineHeight);
    // Tablet grades 5~6: taller sets (the paper is filled); phones and grade 4 keep the mockup heights.
    expect(g6.lineHeight).toBe(WIDE_TALL_PLAIN);
    expect(WIDE_TALL_PLAIN).toBeGreaterThan(LINE_HEIGHT.wide.plain);
    expect(notebookLayout(6, t(['Can', 'you']), 'compact').lineHeight).toBe(LINE_HEIGHT.compact.plain);
    expect(notebookLayout(4, t(['Can', 'you']), 'wide').lineHeight).toBe(LINE_HEIGHT.wide.plain);
    expect(lineTop(g6, 2)).toBeCloseTo(g6.pad + 2 * g6.lineHeight);
  });

  it('placeAnswer flows the words with a gap and wraps at the width; grade 6 edges are the capital and end mark', () => {
    const l = notebookLayout(6, t(['Can', 'you', 'help', 'me,', 'please'], '?'), 'compact');
    const { letters, lines } = placeAnswer(l, t(['Can', 'you', 'help', 'me,', 'please'], '?'));
    expect(letters.map((c) => c.ch).join('')).toBe('Canyouhelpme,please?');
    expect(letters.filter((c) => c.edge).map((c) => c.ch)).toEqual(['C', '?']);
    expect(letters.every((c) => c.x + c.cell <= INK_WIDTH + 1e-6)).toBe(true);
    expect(lines).toBe(Math.max(...letters.map((c) => c.line)) + 1);
    const wide = placeAnswer(l, t(['Can', 'you', 'help', 'me,', 'please'], '?'), INK_WIDTH / 0.74);
    expect(wide.lines).toBeLessThanOrEqual(lines);
  });

  it('inkLines: the sets the writing reaches, at least 1, at most the notebook', () => {
    const l = notebookLayout(5, t(['She', 'goes', 'to', 'school']), 'compact');
    const at = (y: number) => [{ id: 1, points: [{ x: 10, y }] }];
    expect(inkLines(l, [])).toBe(1);
    expect(inkLines(l, at(l.pad + 10))).toBe(1);
    expect(inkLines(l, at(l.pad + l.lineHeight + 1))).toBe(2);
    expect(inkLines(l, at(l.height + 500))).toBe(3);
  });
});

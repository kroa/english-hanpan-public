import { describe, expect, it } from 'vitest';
import { BLANK_LETTERS, TYPED_CELL, TYPING_LINE_HEIGHT, TYPING_PAD, WORD_GAP, placeTyped, typingLayout } from './typed';
import { INK_WIDTH } from './types';

describe('typingLayout (keyboard alternative, ADR 0018 9절)', () => {
  it('a plain notebook: no boxes, no dots, smaller sets than handwriting', () => {
    const l = typingLayout('compact', 2);
    expect(l.guide.kind).toBe('none');
    expect(l.spans).toEqual([]);
    expect(l.lineHeight).toBe(TYPING_LINE_HEIGHT.compact);
    expect(l.letter).toBeCloseTo(TYPING_LINE_HEIGHT.compact * TYPED_CELL);
    expect(l.height).toBeCloseTo(TYPING_LINE_HEIGHT.compact * (2 + 2 * TYPING_PAD));
    expect(TYPING_LINE_HEIGHT.wide).toBeLessThan(TYPING_LINE_HEIGHT.compact);
  });
});

describe('placeTyped', () => {
  const l = typingLayout('compact');
  const cell = l.letter;

  it('words flow with a gap; empty words are blanks; the tail mark follows the last word', () => {
    const p = placeTyped(l, ['we', '', 'run'], '.');
    expect(p.slots.map((s) => [s.word, s.empty, s.line])).toEqual([
      [0, false, 0],
      [1, true, 0],
      [2, false, 0],
    ]);
    expect(p.slots[0]?.x1).toBeCloseTo(2 * cell);
    expect(p.slots[1]?.x0).toBeCloseTo(2 * cell + WORD_GAP * cell);
    expect((p.slots[1]?.x1 ?? 0) - (p.slots[1]?.x0 ?? 0)).toBeCloseTo(BLANK_LETTERS * cell);
    expect(p.letters.map((c) => c.ch).join('')).toBe('werun.');
    expect(p.letters.at(-1)).toMatchObject({ ch: '.', word: -1 });
    expect(p.letters.at(-1)?.x).toBeCloseTo(p.slots[2]?.x1 ?? 0);
    expect(p.lines).toBe(1);
  });

  it('a word that does not fit moves to the next line whole', () => {
    const words = ['elephant', 'giraffe', 'kangaroo', 'crocodile'];
    const p = placeTyped(l, words);
    expect(p.lines).toBeGreaterThan(1);
    for (const s of p.slots) expect(s.x0 === 0 || s.x1 <= INK_WIDTH).toBe(true);
    // letters of one word share a line
    for (let w = 0; w < words.length; w += 1) expect(new Set(p.letters.filter((c) => c.word === w).map((c) => c.line)).size).toBe(1);
  });

  it('nothing typed: one line of blanks', () => {
    const p = placeTyped(l, ['', '']);
    expect(p.letters).toEqual([]);
    expect(p.slots.every((s) => s.empty)).toBe(true);
    expect(p.lines).toBe(1);
  });

  it('measured widths replace the letter estimate, so every gap between words is the same', () => {
    const p = placeTyped(l, ['the', 'rocket', 'flies'], '', INK_WIDTH, [60, 170, 95]);
    const gaps = p.slots.slice(1).map((s, i) => s.x0 - (p.slots[i]?.x1 ?? 0));
    expect(gaps.every((g) => Math.abs(g - WORD_GAP * cell) < 1e-9)).toBe(true);
    expect((p.slots[1]?.x1 ?? 0) - (p.slots[1]?.x0 ?? 0)).toBe(170);
  });
});

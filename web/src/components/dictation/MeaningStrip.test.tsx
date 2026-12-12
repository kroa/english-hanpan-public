// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { GRADES } from '../../lib/grade';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { MeaningStrip } from './MeaningStrip';

afterEach(cleanup);

describe('MeaningStrip (dictation-game.md 2-2절)', () => {
  it('reads "뜻: ..." for a screen reader and shows the meaning once', () => {
    render(<MeaningStrip ko="고양이가 자요." grade={3} />);
    const strip = screen.getByTestId('meaning-strip');
    expect(strip.textContent).toContain('뜻: 고양이가 자요.');
    expect(strip.querySelector('.sr-only')?.textContent).toBe('뜻: ');
    expect(screen.getByTestId('dictation-ko').textContent).toBe('고양이가 자요.');
  });

  it('grades 1~2 have the bubble tail and no chip; grades 3~6 have the chip; both are hidden from assistive tech', () => {
    for (const grade of GRADES) {
      const { container } = render(<MeaningStrip ko="뜻" grade={grade} />);
      const tail = container.querySelector('.meaning-strip-tail');
      const chip = container.querySelector('.meaning-strip-chip');
      expect(tail !== null).toBe(grade <= 2);
      expect(chip !== null).toBe(grade >= 3);
      expect((tail ?? chip)?.getAttribute('aria-hidden')).toBe('true');
      cleanup();
    }
  });

  it('has no role or tab stop, and the size floor per grade is 24 / 20 / 18px', () => {
    render(<MeaningStrip ko="뜻" grade={1} />);
    const strip = screen.getByTestId('meaning-strip');
    expect(strip.tagName).toBe('P');
    expect(strip.getAttribute('role')).toBeNull();
    expect(strip.getAttribute('tabindex')).toBeNull();
    const css = readFileSync(resolve(process.cwd(), 'web/src/components/dictation/MeaningStrip.css'), 'utf8');
    expect(css).toMatch(/\.meaning-strip \{[^}]*font-size: 18px/);
    expect(css).toMatch(/data-grade='1'\],[^{]*\{[^}]*font-size: 24px/);
    expect(css).toMatch(/data-grade='3'\],[^{]*\{[^}]*font-size: 20px/);
  });
});

import { describe, expect, it } from 'vitest';
import { emptyProgress, type WordStat } from './learning';
import { reviewWordCount, TEEN_DAILY_STAR_GOAL } from './teenHome';
import { bandName, choiceOfBand } from './bandChoice';

const word = (c: number, w: number): WordStat => ({ c, w, last: '2026-11-22' });

describe('reviewWordCount', () => {
  it('is 0 for an empty record', () => {
    expect(reviewWordCount(emptyProgress())).toBe(0);
  });
  it('counts words missed at least as often as answered right (boundary: equal counts as review, one more right does not)', () => {
    const p = { ...emptyProgress(), words: { a: word(0, 1), b: word(1, 1), c: word(2, 1), d: word(5, 0), e: word(0, 0) } };
    expect(reviewWordCount(p)).toBe(2);
  });
});

describe('band choice names', () => {
  it('maps every elementary grade to one button and the rest to themselves', () => {
    expect(choiceOfBand('elem-1')).toBe('elem');
    expect(choiceOfBand('elem-6')).toBe('elem');
    expect(choiceOfBand('middle')).toBe('middle');
    expect(bandName('high')).toBe('고등');
    expect(bandName('adult')).toBe('성인');
    expect(bandName('elem-4')).toBe('초등');
  });
  it('the daily goal is one round of 3 stars', () => {
    expect(TEEN_DAILY_STAR_GOAL).toBe(3);
  });
});

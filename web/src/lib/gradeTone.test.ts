import { describe, expect, it } from 'vitest';
import { GRADE_BANDS } from './grade';
import { gradeTone } from './gradeTone';

describe('gradeTone', () => {
  it('has short copy for every grade band', () => {
    for (const { id } of GRADE_BANDS) {
      const tone = gradeTone(id);
      expect(tone.homeGreeting.length).toBeGreaterThan(0);
      expect(tone.homeGreeting.length).toBeLessThanOrEqual(20);
      expect(tone.cheer.length).toBeLessThanOrEqual(6);
    }
  });
  it('is playful for 1-2 and challenge-oriented for 5-6', () => {
    expect(gradeTone('1-2').cheer).toBe('해 보자!');
    expect(gradeTone('5-6').cheer).toBe('도전!');
  });
});

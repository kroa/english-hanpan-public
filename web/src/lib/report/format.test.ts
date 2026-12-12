import { describe, expect, it } from 'vitest';
import { attendanceFraction, changeLabel, percent, weekRangeLabel } from './format';

describe('report wording', () => {
  it('percent rounds to whole points', () => {
    expect(percent(0)).toBe('0%');
    expect(percent(1)).toBe('100%');
    expect(percent(0.925)).toBe('93%');
    expect(percent(2 / 3)).toBe('67%');
  });
  it('changeLabel: sign, whole points, and no change inside half a point', () => {
    expect(changeLabel(0.04)).toBe('+4%p');
    expect(changeLabel(-0.03)).toBe('-3%p');
    expect(changeLabel(0)).toBe('변화 없음');
    expect(changeLabel(0.004)).toBe('변화 없음');
    expect(changeLabel(-0.004)).toBe('변화 없음');
    expect(changeLabel(0.006)).toBe('+1%p');
    expect(changeLabel(1)).toBe('+100%p');
  });
  it('weekRangeLabel runs Monday to Sunday, across month and year ends', () => {
    expect(weekRangeLabel('2026-11-30')).toBe('11.30 ~ 12.6');
    expect(weekRangeLabel('2026-12-28')).toBe('12.28 ~ 1.3');
  });
  it('attendanceFraction (acceptance 19: 0, 5 and 7 days)', () => {
    expect(attendanceFraction(0)).toBe(0);
    expect(attendanceFraction(5)).toBeCloseTo(5 / 7);
    expect(attendanceFraction(7)).toBe(1);
    expect(attendanceFraction(9)).toBe(1);
    expect(attendanceFraction(-1)).toBe(0);
  });
});

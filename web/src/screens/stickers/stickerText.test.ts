import { describe, expect, it } from 'vitest';
import { stickerDayLabel } from './stickerText';

describe('stickerDayLabel', () => {
  it('drops leading zeros: "11월 3일", "1월 23일"', () => {
    expect(stickerDayLabel('2026-11-03')).toBe('11월 3일');
    expect(stickerDayLabel('2027-01-23')).toBe('1월 23일');
  });
});

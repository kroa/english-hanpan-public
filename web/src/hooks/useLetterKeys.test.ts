import { describe, expect, it } from 'vitest';
import { physicalKey } from './useLetterKeys';

describe('physicalKey (dictation games, ADR 0013 9절 / ADR 0018 PR4)', () => {
  it('word mode: letters only, lower case; space and marks are left alone', () => {
    expect(physicalKey('A', null)).toBe('a');
    expect(physicalKey('z', null)).toBe('z');
    expect(physicalKey(' ', null)).toBeNull();
    expect(physicalKey('.', null)).toBeNull();
  });

  it('sentence mode, grades 3~5: lower case and the space; no marks', () => {
    const loose = { strict: false };
    expect(physicalKey('W', loose)).toBe('w');
    expect(physicalKey(' ', loose)).toBe(' ');
    expect(physicalKey('?', loose)).toBeNull();
  });

  it("sentence mode, grade 6: capitals kept, the space and ' , . ? !", () => {
    const strict = { strict: true };
    expect(physicalKey('W', strict)).toBe('W');
    for (const k of ["'", ',', '.', '?', '!', ' ']) expect(physicalKey(k, strict)).toBe(k);
    for (const k of ['Shift', 'Tab', '1', ';', 'é', 'ArrowLeft']) expect(physicalKey(k, strict)).toBeNull();
  });
});

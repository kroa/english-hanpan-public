import { describe, expect, it } from 'vitest';
import { gradeOfPackId } from './schema';

describe('gradeOfPackId (the one place that reads the grade prefix, ADR 0012 3절)', () => {
  it('reads g1..g6 and rejects every other shape', () => {
    expect(gradeOfPackId('g1-animals')).toBe(1);
    expect(gradeOfPackId('g6-nature')).toBe(6);
    expect(gradeOfPackId('g7-x')).toBeNull();
    expect(gradeOfPackId('g0-x')).toBeNull();
    expect(gradeOfPackId('animals')).toBeNull();
    expect(gradeOfPackId('g2food')).toBeNull();
  });
});

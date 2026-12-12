import { describe, expect, it } from 'vitest';
import { DEFAULT_GRADE, GRADES, GRADE_BANDS, gradeFromLegacyBand, gradeLabel, gradeToBand, isGrade } from './grade';

describe('grade bands', () => {
  it('lists the three mood bands in order and defaults to grade 3', () => {
    expect(GRADE_BANDS.map((g) => g.id)).toEqual(['1-2', '3-4', '5-6']);
    expect(DEFAULT_GRADE).toBe(3);
  });

  it('labels grades', () => {
    expect(GRADES.map(gradeLabel)).toEqual(['1학년', '2학년', '3학년', '4학년', '5학년', '6학년']);
  });

  it('converts legacy bands to grades, unknown values to the default', () => {
    expect(gradeFromLegacyBand('1-2')).toBe(2);
    expect(gradeFromLegacyBand('3-4')).toBe(4);
    expect(gradeFromLegacyBand('5-6')).toBe(6);
    for (const v of ['7-8', 3, null, undefined, '', {}]) expect(gradeFromLegacyBand(v)).toBe(3);
  });
});

describe('school grades (ADR 0010)', () => {
  it('accepts 1..6 integers only', () => {
    expect(GRADES).toEqual([1, 2, 3, 4, 5, 6]);
    for (const g of GRADES) expect(isGrade(g)).toBe(true);
    for (const v of [0, 7, 2.5, '3', null, undefined]) expect(isGrade(v)).toBe(false);
  });

  it('maps each grade to its band at the boundaries', () => {
    expect(GRADES.map(gradeToBand)).toEqual(['1-2', '1-2', '3-4', '3-4', '5-6', '5-6']);
  });
});

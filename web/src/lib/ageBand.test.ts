import { describe, expect, it } from 'vitest';
import { AGE_BANDS, bandOfGrade, canChangeAgeBand, gradeOfBand, isAgeBand, isElementary, parseAgeBand, toneOfBand, type AgeBand } from './ageBand';
import { companionVisible } from './companion/access';
import { changeAgeBand, changeGrade, type Profile } from './profile';

const ELEM: AgeBand[] = ['elem-1', 'elem-2', 'elem-3', 'elem-4', 'elem-5', 'elem-6'];
const OTHER: AgeBand[] = ['middle', 'high', 'adult'];

describe('ageBand values', () => {
  it('has exactly nine values', () => { expect([...AGE_BANDS]).toEqual([...ELEM, ...OTHER]); });
  it.each([...ELEM, ...OTHER])('accepts %s', (b) => { expect(isAgeBand(b)).toBe(true); });
  it.each(['elem-0', 'elem-7', 'elem', 'Middle', '', 'college', 3, null, undefined, {}, ['adult']])('rejects %j', (v) => { expect(isAgeBand(v)).toBe(false); });
  it('isElementary is true only for elem-1..6', () => {
    expect(ELEM.every(isElementary)).toBe(true);
    expect(OTHER.some(isElementary)).toBe(false);
  });
  it('gradeOfBand: elem-N -> N, others -> 6', () => {
    expect(ELEM.map(gradeOfBand)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(OTHER.map(gradeOfBand)).toEqual([6, 6, 6]);
  });
  it('bandOfGrade is the inverse for elementary', () => { expect(([1, 2, 3, 4, 5, 6] as const).map(bandOfGrade)).toEqual(ELEM); });
  it('toneOfBand groups six tones', () => {
    expect(AGE_BANDS.map(toneOfBand)).toEqual(['g12', 'g12', 'g34', 'g34', 'g56', 'g56', 'middle', 'high', 'adult']);
  });
});

describe('parseAgeBand (damaged values fall back to elementary)', () => {
  it('keeps a valid band', () => { expect(parseAgeBand('adult', 2)).toBe('adult'); });
  it('uses the old grade for a damaged band', () => { expect(parseAgeBand('hacked', 5)).toBe('elem-5'); });
  it.each([undefined, null, 7, 0, 2.5, '3', NaN])('uses the default grade 3 when both are bad (%j)', (g) => { expect(parseAgeBand(42, g)).toBe('elem-3'); });
});

describe('canChangeAgeBand', () => {
  it.each(['middle', 'high', 'adult'] as const)('elementary -> %s needs the parent unlock', (to) => {
    expect(canChangeAgeBand('elem-3', to, false)).toBe(false);
    expect(canChangeAgeBand('elem-3', to, true)).toBe(true);
  });
  it('every elementary band is covered', () => {
    for (const from of ELEM) expect(canChangeAgeBand(from, 'adult', false)).toBe(false);
  });
  it('middle -> high/adult needs the unlock too (spec 5-3)', () => {
    expect(canChangeAgeBand('middle', 'high', false)).toBe(false);
    expect(canChangeAgeBand('middle', 'adult', true)).toBe(true);
  });
  it('going back to elementary, staying, and grade changes are always allowed', () => {
    for (const from of AGE_BANDS) expect(canChangeAgeBand(from, 'elem-2', false)).toBe(true);
    expect(canChangeAgeBand('adult', 'adult', false)).toBe(true);
    expect(canChangeAgeBand('high', 'adult', false)).toBe(true);
    expect(canChangeAgeBand('adult', 'middle', false)).toBe(true);
  });
  it('refuses a value that is not a band', () => {
    expect(canChangeAgeBand('elem-1', 'teacher' as AgeBand, true)).toBe(false);
  });
});

describe('companionVisible (single gate)', () => {
  it.each(ELEM)('is hidden for %s', (b) => { expect(companionVisible(b)).toBe(false); });
  it.each(OTHER)('is visible for %s', (b) => { expect(companionVisible(b)).toBe(true); });
});

describe('changeAgeBand', () => {
  const p: Profile = { id: 'a', nickname: '콩', grade: 3, ageBand: 'elem-3', createdAt: '2026-11-22T00:00:00.000Z', confirmGrade: true };
  it('moves band and derived grade, clears the flag, keeps identity', () => {
    expect(changeAgeBand(p, 'adult')).toEqual({ id: 'a', nickname: '콩', grade: 6, ageBand: 'adult', createdAt: p.createdAt });
  });
  it('changeGrade keeps the band elementary', () => { expect(changeGrade({ ...p, ageBand: 'adult', grade: 6 }, 2).ageBand).toBe('elem-2'); });
});

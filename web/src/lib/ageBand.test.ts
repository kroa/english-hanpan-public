import { describe, expect, it } from 'vitest';
import { AGE_BANDS, bandOfGrade, canChangeAgeBand, gradeOfBand, isAgeBand, isElementary, parseAgeBand, toneOfBand, type AgeBand } from './ageBand';
import { companionVisible } from './companion/access';
import { changeAgeBandChecked, changeGrade, type Profile } from './profile';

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

describe('changeAgeBandChecked (the one door: rule check + change)', () => {
  const p: Profile = { id: 'a', nickname: '콩', grade: 3, ageBand: 'elem-3', createdAt: '2026-11-22T00:00:00.000Z', confirmGrade: true };
  it('moves band and derived grade, clears the flag, keeps identity (parent unlocked)', () => {
    expect(changeAgeBandChecked(p, 'adult', true)).toEqual({ id: 'a', nickname: '콩', grade: 6, ageBand: 'adult', createdAt: p.createdAt });
  });
  it('refuses elementary -> middle/high/adult and middle -> high/adult without the unlock', () => {
    for (const to of ['middle', 'high', 'adult'] as const) expect(changeAgeBandChecked(p, to, false)).toBeNull();
    const mid: Profile = { ...p, ageBand: 'middle', grade: 6 };
    expect(changeAgeBandChecked(mid, 'high', false)).toBeNull();
    expect(changeAgeBandChecked(mid, 'adult', false)).toBeNull();
  });
  it('allows going back to elementary, staying put and elementary grade moves without the unlock', () => {
    expect(changeAgeBandChecked({ ...p, ageBand: 'adult', grade: 6 }, 'elem-2', false)?.grade).toBe(2);
    expect(changeAgeBandChecked(p, 'elem-3', false)?.ageBand).toBe('elem-3');
    expect(changeAgeBandChecked(p, 'elem-6', false)?.grade).toBe(6);
  });
  it('agrees with canChangeAgeBand for every pair and both unlock states', () => {
    for (const from of AGE_BANDS) for (const to of AGE_BANDS) for (const unlocked of [false, true]) {
      const profile: Profile = { ...p, ageBand: from, grade: gradeOfBand(from) };
      expect(changeAgeBandChecked(profile, to, unlocked) !== null).toBe(canChangeAgeBand(from, to, unlocked));
    }
  });
  it('rejects a value that is not an age band', () => {
    expect(changeAgeBandChecked(p, 'senior' as never, true)).toBeNull();
  });
  it('changeGrade keeps the band elementary', () => { expect(changeGrade({ ...p, ageBand: 'adult', grade: 6 }, 2).ageBand).toBe('elem-2'); });
});

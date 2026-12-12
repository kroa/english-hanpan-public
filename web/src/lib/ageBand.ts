/**
 * Age band (ADR 0019 1절): the one stored value that says which course a profile follows. A single button choice;
 * no birth date, no age number, never sent to a server or to analytics. Pure.
 */
import { DEFAULT_GRADE, GRADES, type Grade } from './grade';

export const AGE_BANDS = ['elem-1', 'elem-2', 'elem-3', 'elem-4', 'elem-5', 'elem-6', 'middle', 'high', 'adult'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

export function isAgeBand(value: unknown): value is AgeBand {
  return typeof value === 'string' && (AGE_BANDS as readonly string[]).includes(value);
}

export function isElementary(band: AgeBand): boolean {
  return band.startsWith('elem-');
}

export const bandOfGrade = (grade: Grade): AgeBand => `elem-${grade}`;

/** elem-N -> N; every other band -> 6 (the upper limit for code that reads the elementary tables). */
export function gradeOfBand(band: AgeBand): Grade {
  return isElementary(band) ? (Number(band.slice(5)) as Grade) : 6;
}

export type Tone = 'g12' | 'g34' | 'g56' | 'middle' | 'high' | 'adult';

/** The only place that maps a band to its six mood groups. */
export function toneOfBand(band: AgeBand): Tone {
  if (!isElementary(band)) return band as 'middle' | 'high' | 'adult';
  const grade = gradeOfBand(band);
  return grade <= 2 ? 'g12' : grade <= 4 ? 'g34' : 'g56';
}

/**
 * Reads a stored band. A damaged value becomes `elem-<fallbackGrade>` (elementary is always the safe side);
 * a fallback that is not a grade becomes the default grade.
 */
export function parseAgeBand(value: unknown, fallbackGrade?: unknown): AgeBand {
  if (isAgeBand(value)) return value;
  const grade = typeof fallbackGrade === 'number' && (GRADES as readonly number[]).includes(fallbackGrade) ? (fallbackGrade as Grade) : DEFAULT_GRADE;
  return bandOfGrade(grade);
}

/**
 * Whether the band may change from `from` to `to`. Moving out of an elementary or middle band into a higher one
 * needs the parent screen unlocked (legal condition: elementary stays on the elementary course by default).
 * Going back to elementary, staying put, or moving between elementary grades is always allowed.
 */
export function canChangeAgeBand(from: AgeBand, to: AgeBand, parentUnlocked: boolean): boolean {
  if (!isAgeBand(from) || !isAgeBand(to)) return false;
  if (from === to || isElementary(to)) return true;
  if (isElementary(from) || from === 'middle') return parentUnlocked;
  return true;
}

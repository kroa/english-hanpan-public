/** School year 1~6: the single source of truth for profiles, word difficulty and judging (ADR 0012). */
export type Grade = 1 | 2 | 3 | 4 | 5 | 6;
export const GRADES: readonly Grade[] = [1, 2, 3, 4, 5, 6];

/** Used for the dev preview and for unknown legacy values (was '3-4'). */
export const DEFAULT_GRADE: Grade = 3;

export function isGrade(value: unknown): value is Grade {
  return typeof value === 'number' && (GRADES as readonly number[]).includes(value);
}

export function gradeLabel(grade: Grade): string {
  return `${grade}학년`;
}

/**
 * Screen mood group (copy, theme, effects). Derived from a Grade, never stored.
 * Narrowed meaning since ADR 0012: it no longer says anything about difficulty.
 */
export type GradeBand = '1-2' | '3-4' | '5-6';

/** Dev showcase only. Setup and grade change screens use GRADES + gradeLabel. */
export const GRADE_BANDS: readonly { id: GradeBand; label: string }[] = [
  { id: '1-2', label: '1~2학년' },
  { id: '3-4', label: '3~4학년' },
  { id: '5-6', label: '5~6학년' },
];

/** The only place that maps a grade to its mood group: 1·2 -> '1-2', 3·4 -> '3-4', 5·6 -> '5-6'. */
export function gradeToBand(grade: Grade): GradeBand {
  return grade <= 2 ? '1-2' : grade <= 4 ? '3-4' : '5-6';
}

/** Storage v1 held a band; v2 holds a grade. '1-2' -> 2, '3-4' -> 4, '5-6' -> 6, anything else -> DEFAULT_GRADE. */
export function gradeFromLegacyBand(value: unknown): Grade {
  if (value === '1-2') return 2;
  if (value === '3-4') return 4;
  if (value === '5-6') return 6;
  return DEFAULT_GRADE;
}

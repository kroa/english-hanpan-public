/** Unit unlock and progress rules (ADR 0021 3절). Pure: no storage, no entitlement, no React. */
import { COURSE_ID_PATTERN, type CourseDef, type UnitIndexEntry } from '../../data/courseSchema';

export type CourseDone = Readonly<Record<string, Readonly<Record<string, 1 | 2 | 3>>>>;
export type UnitStatus = 'done' | 'open' | 'locked';

const bestStars = (done: CourseDone, courseId: string, unitId: string): number => {
  const byCourse = Object.hasOwn(done, courseId) ? done[courseId] : undefined;
  return byCourse !== undefined && Object.hasOwn(byCourse, unitId) ? (byCourse[unitId] ?? 0) : 0;
};

export function unitStars(course: CourseDef, done: CourseDone, unitId: string): 0 | 1 | 2 | 3 {
  return bestStars(done, course.id, unitId) as 0 | 1 | 2 | 3;
}

/** `done` = own stars >= 1 (kept even if earlier data is gone). Else the first unit, or one whose previous unit has stars >= 1, is `open`. */
export function unitStatus(course: CourseDef, done: CourseDone, unitId: string): UnitStatus | null {
  const index = course.units.findIndex((u) => u.id === unitId);
  if (index < 0) return null;
  if (bestStars(done, course.id, unitId) >= 1) return 'done';
  if (index === 0) return 'open';
  const prev = course.units[index - 1];
  return prev !== undefined && bestStars(done, course.id, prev.id) >= 1 ? 'open' : 'locked';
}

export function isUnitOpen(course: CourseDef, done: CourseDone, unitId: string): boolean {
  const status = unitStatus(course, done, unitId);
  return status === 'done' || status === 'open';
}

/** The "continue" unit: the first `open` unit in index order (not `done`). `null` when every unit is done or the course is empty. */
export function nextUnit(course: CourseDef, done: CourseDone): UnitIndexEntry | null {
  return course.units.find((u) => unitStatus(course, done, u.id) === 'open') ?? null;
}

/**
 * Records a finished unit: keeps the best stars only. Anything that is not an integer 1..3 or an id outside the id pattern
 * returns the same object. Never changes its input.
 */
export function recordUnitResult(done: CourseDone, courseId: string, unitId: string, stars: number): CourseDone {
  if (!Number.isInteger(stars) || stars < 1 || stars > 3) return done;
  if (!COURSE_ID_PATTERN.test(courseId) || !COURSE_ID_PATTERN.test(unitId)) return done;
  if (bestStars(done, courseId, unitId) >= stars) return done;
  const before = Object.hasOwn(done, courseId) ? done[courseId] : undefined;
  return { ...done, [courseId]: { ...before, [unitId]: stars as 1 | 2 | 3 } };
}

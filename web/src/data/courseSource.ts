/**
 * The bundled (free) courses: `data/courses/<id>/course.json` is loaded with the app, unit files are lazy chunks
 * fetched when a unit opens (ADR 0021 1·6절). Only the free units live here.
 */
import { COURSE_ID_PATTERN, type CourseDef, type UnitDef } from './courseSchema';

const courseModules = import.meta.glob<CourseDef>('./courses/*/course.json', { eager: true, import: 'default' });
const unitLoaders = import.meta.glob<UnitDef>('./courses/*/units/*.json', { import: 'default' });

/** Every bundled course, sorted by id so the order is stable. */
export const COURSES: readonly CourseDef[] = Object.entries(courseModules)
  .sort(([a], [b]) => a.localeCompare(b))
  .map(([, def]) => def);

export function courseById(courseId: string): CourseDef | undefined {
  return COURSES.find((c) => c.id === courseId);
}

/** Loads one bundled unit. A unit that is not free or does not exist is `not_found` (never returned). */
export async function loadBundledUnit(courseId: string, unitId: string): Promise<UnitDef | null> {
  if (!COURSE_ID_PATTERN.test(courseId) || !COURSE_ID_PATTERN.test(unitId)) return null;
  const load = unitLoaders[`./courses/${courseId}/units/${unitId}.json`];
  if (!load) return null;
  try {
    const unit = await load();
    return unit.free ? unit : null;
  } catch {
    return null;
  }
}

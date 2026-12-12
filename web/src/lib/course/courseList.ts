/** Which courses a band follows (ADR 0019 2절): the one place that maps a band to courses. Elementary has none. Pure. */
import type { AgeBand } from '../ageBand';
import type { CourseDef } from '../../data/courseSchema';

export function coursesForBand(band: AgeBand, all: readonly CourseDef[]): readonly CourseDef[] {
  const courseBand = band === 'middle' || band === 'high' || band === 'adult' ? band : null;
  if (courseBand === null) return [];
  return all.filter((c) => c.band === courseBand);
}

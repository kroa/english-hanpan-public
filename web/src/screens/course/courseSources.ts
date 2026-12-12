import { COURSES, courseById, loadBundledUnit } from '../../data/courseSource';
import { bundledSource, createUnitSource } from '../../lib/course/unitSource';

export { COURSES, courseById };
/** Free units only for now: the remote (paid) source is null (ADR 0021 6절). */
export const unitSource = createUnitSource({ bundled: bundledSource(loadBundledUnit), remote: null }, courseById);

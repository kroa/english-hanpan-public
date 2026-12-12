/** Where a unit's words and sentences come from (ADR 0021 6절). Screens know this interface, never a path or fetch. */
import type { CourseDef, UnitDef } from '../../data/courseSchema';

export type UnitLoadError = 'not_found' | 'forbidden' | 'unauthorized' | 'unavailable' | 'network';
export type UnitLoadResult = { readonly ok: true; readonly unit: UnitDef } | { readonly ok: false; readonly error: UnitLoadError };
export interface UnitSource {
  load(courseId: string, unitId: string): Promise<UnitLoadResult>;
}

/** Free units come from the bundled files; paid units need `remote` (null for now: `unavailable`). */
export function createUnitSource(deps: { bundled: UnitSource; remote: UnitSource | null }, index: (courseId: string) => CourseDef | undefined): UnitSource {
  return {
    async load(courseId, unitId) {
      const entry = index(courseId)?.units.find((u) => u.id === unitId);
      if (!entry) return { ok: false, error: 'not_found' };
      if (entry.free) return deps.bundled.load(courseId, unitId);
      return deps.remote ? deps.remote.load(courseId, unitId) : { ok: false, error: 'unavailable' };
    },
  };
}

/** Wraps a loader of bundled files. A unit file that says `free:false` is never handed out. */
export function bundledSource(loadUnit: (courseId: string, unitId: string) => Promise<UnitDef | null>): UnitSource {
  return {
    async load(courseId, unitId) {
      const unit = await loadUnit(courseId, unitId);
      return unit && unit.free ? { ok: true, unit } : { ok: false, error: 'not_found' };
    },
  };
}

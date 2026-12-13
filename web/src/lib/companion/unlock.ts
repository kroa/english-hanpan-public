/**
 * Companion dog unlocks (docs/specs/expansion-teen-adult.md 7-3, ADR 0019 5절). Everything is derived from the star
 * total and `progress.items`; no new stored field. Elementary bands never get a plan (the single gate is `companionVisible`).
 * Pure.
 */
import type { AgeBand } from '../ageBand';
import { COMPANION_LEVELS, levelFromStars } from '../level';
import type { Progress } from '../learning';
import { kstDay } from '../time';
import { VISIT_MARKER } from '../../data/companion/companionSchema';
import { companionVisible } from './access';

/** The gift id written into `progress.items` on the first visit; it is also the "already visited" marker. */
export const FIRST_VISIT_ITEM = 'pal-invite-card';

export type CompanionSpot = 'none' | 'bed' | 'beside';

export interface CompanionPlan {
  /** False for every elementary band: nothing below may render. */
  readonly visible: boolean;
  readonly level: number;
  /** Level 5: the knock-and-visit scene. */
  readonly firstVisit: boolean;
  /** Level 8: visits get a fixed greeting (not wired to a screen yet). */
  readonly greets: boolean;
  /** Level 10: a bed spot, the dog naps there. */
  readonly bed: boolean;
  /** Level 15: the dog lives in the room, beside Mongle. */
  readonly movedIn: boolean;
  /** Level 20: family-photo wall item (not wired to a screen yet). */
  readonly familyPhoto: boolean;
  /** Where the dog stands in the room while no visit scene plays. */
  readonly spot: CompanionSpot;
  /** The first-visit scene is due: level 5 reached and the gift is not stored yet. */
  readonly needsFirstVisit: boolean;
}

const HIDDEN: CompanionPlan = {
  visible: false,
  level: 1,
  firstVisit: false,
  greets: false,
  bed: false,
  movedIn: false,
  familyPhoto: false,
  spot: 'none',
  needsFirstVisit: false,
};

export function companionPlan(band: AgeBand, stars: number, items?: Readonly<Record<string, string>>): CompanionPlan {
  if (!companionVisible(band)) return HIDDEN;
  const level = levelFromStars(stars);
  const firstVisit = level >= COMPANION_LEVELS.firstVisit;
  const bed = level >= COMPANION_LEVELS.room;
  const movedIn = level >= COMPANION_LEVELS.moveIn;
  const visited = items !== undefined && Object.hasOwn(items, FIRST_VISIT_ITEM);
  return {
    visible: true,
    level,
    firstVisit,
    greets: level >= COMPANION_LEVELS.visitsOften,
    bed,
    movedIn,
    familyPhoto: level >= COMPANION_LEVELS.familyPhoto,
    spot: movedIn ? 'beside' : bed ? 'bed' : 'none',
    needsFirstVisit: firstVisit && !visited,
  };
}

/**
 * Records the first visit (writes the gift id into `items`). Returns the same object when the band is elementary,
 * level 5 is not reached, or the visit is already stored (so a repeat call changes nothing).
 */
export function markFirstVisit(progress: Progress, band: AgeBand, now: Date): Progress {
  if (!companionPlan(band, progress.stars, progress.items).needsFirstVisit) return progress;
  const day = kstDay(now);
  return { ...progress, items: { ...progress.items, [FIRST_VISIT_ITEM]: day, [VISIT_MARKER]: day } };
}

export { VISIT_MARKER };

const DAY_MS = 24 * 60 * 60 * 1000;
/** Days since 1970-01-01 in KST (the day number `visitDue` takes the parity of). */
export function kstDayIndex(now: Date): number {
  return Math.floor(new Date(`${kstDay(now)}T00:00:00Z`).getTime() / DAY_MS);
}

/**
 * Daily visit (ADR 0023 1절): levels 5..9 only (from 10 the dog has a spot), every other KST day ("sometimes", no random),
 * once a day. The compare is `!==`, so a stored date in the future or a clock set back unlocks again the next day.
 */
export function visitDue(plan: CompanionPlan, items: Readonly<Record<string, string>> | undefined, now: Date): boolean {
  if (!plan.visible || plan.level < COMPANION_LEVELS.firstVisit || plan.level >= COMPANION_LEVELS.room || plan.needsFirstVisit) return false;
  if (kstDayIndex(now) % 2 !== 0) return false;
  return items?.[VISIT_MARKER] !== kstDay(now);
}

/** Records today's visit. Same object when elementary, below level 5, or already recorded today. */
export function markVisit(progress: Progress, band: AgeBand, now: Date): Progress {
  const plan = companionPlan(band, progress.stars, progress.items);
  if (!plan.visible || plan.level < COMPANION_LEVELS.firstVisit) return progress;
  if (plan.needsFirstVisit) return markFirstVisit(progress, band, now);
  const day = kstDay(now);
  if (progress.items?.[VISIT_MARKER] === day) return progress;
  return { ...progress, items: { ...progress.items, [VISIT_MARKER]: day } };
}

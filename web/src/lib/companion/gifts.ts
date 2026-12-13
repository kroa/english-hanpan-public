/**
 * Companion gifts (ADR 0023 2절): every gift whose level is reached is written into `items` once. State check, not an
 * event (the invite card is excluded: the first visit scene writes it, markFirstVisit): calling again changes nothing. No chance, no cost. Elementary bands get nothing (layer b of the three-layer hiding).
 */
import type { AgeBand } from '../ageBand';
import type { CompanionItemDef } from '../../data/companion/companionSchema';
import { levelFromStars } from '../level';
import type { Progress } from '../learning';
import { kstDay } from '../time';
import { companionVisible } from './access';
import { FIRST_VISIT_ITEM } from './unlock';

export function grantCompanionGifts(progress: Progress, band: AgeBand, now: Date, defs: readonly CompanionItemDef[]): Progress {
  if (!companionVisible(band)) return progress;
  const level = levelFromStars(progress.stars);
  const due = defs.filter((d) => d.unlockLevel <= level && d.id !== FIRST_VISIT_ITEM && progress.items?.[d.id] === undefined);
  if (due.length === 0) return progress;
  const day = kstDay(now);
  return { ...progress, items: { ...progress.items, ...Object.fromEntries(due.map((d) => [d.id, day])) } };
}

/** Companion defs the child owns (value in `items`), for the elementary-safe list a screen shows. */
export function ownedCompanionItems(progress: Progress, band: AgeBand, defs: readonly CompanionItemDef[]): readonly CompanionItemDef[] {
  if (!companionVisible(band)) return [];
  return defs.filter((d) => progress.items !== undefined && Object.hasOwn(progress.items, d.id));
}

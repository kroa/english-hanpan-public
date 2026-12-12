/**
 * Decor unlocking (ADR 0014 2절). Pure: no React, no storage. The catalog is passed in, so tests can use a small one.
 * Items are only ever added, never taken back (a grade change or a lower star count keeps what the child has).
 */
import type { DecorDef } from '../data/decorSchema';
import type { GradeBand } from './grade';
import type { Progress } from './learning';
import { UNSEEN_MAX } from './stickers';
import { seasonDaysOf } from './season';
import { kstDay } from './time';

export interface DecorGrant {
  readonly progress: Progress;
  /** Newly granted items, in catalog order. */
  readonly granted: readonly DecorDef[];
}

export const ownsDecor = (progress: Progress, def: DecorDef): boolean =>
  def.source.by === 'default' || (progress.items !== undefined && Object.hasOwn(progress.items, def.id));

function eligible(progress: Progress, band: GradeBand, def: DecorDef): boolean {
  const src = def.source;
  if (src.by === 'stars') return progress.stars >= src.stars[band];
  if (src.by === 'set') {
    const have = src.stickers.filter((id) => progress.stickers !== undefined && Object.hasOwn(progress.stickers, id)).length;
    return have >= src.need;
  }
  if (src.by === 'season') return seasonDaysOf(progress, src.seasonId) >= src.days;
  return false; // default is always owned; box items come from the treasure box (2nd release)
}

/**
 * Gives `defs` to the child: writes KST day into `items`, appends new ids to `unseenItems`, and caps at UNSEEN_MAX.
 * Pure: returns the same progress object when `defs` is empty.
 */
export function giveItems(progress: Progress, defs: readonly DecorDef[], now: Date): Progress {
  if (defs.length === 0) return progress;
  const day = kstDay(now);
  const items = { ...progress.items, ...Object.fromEntries(defs.map((d) => [d.id, day])) };
  const before = progress.unseenItems ?? [];
  const unseen = [...before, ...defs.map((d) => d.id).filter((id) => !before.includes(id))];
  return { ...progress, items, unseenItems: unseen.slice(-UNSEEN_MAX) };
}

/**
 * State check, not an event: grants every stars/set item the child qualifies for and does not own yet. Calling it again
 * with the result changes nothing (returns the same progress object).
 */
export function grantDecor(progress: Progress, band: GradeBand, catalog: readonly DecorDef[], now: Date): DecorGrant {
  const granted = catalog.filter((def) => !ownsDecor(progress, def) && eligible(progress, band, def));
  if (granted.length === 0) return { progress, granted: [] };
  return { progress: giveItems(progress, granted, now), granted };
}

export interface NextGift {
  readonly item: DecorDef;
  readonly starsLeft: number;
  /** Star total at the previous milestone (0 before the first) and at this one: the progress bar's ends. */
  readonly from: number;
  readonly to: number;
}

/** The next star gift: lowest step the child does not own yet; null when all are collected. */
export function nextStarGift(progress: Progress, band: GradeBand, catalog: readonly DecorDef[]): NextGift | null {
  const steps = catalog
    .flatMap((def) => (def.source.by === 'stars' ? [{ def, step: def.source.step, need: def.source.stars[band] }] : []))
    .sort((a, b) => a.step - b.step);
  const idx = steps.findIndex((s) => !ownsDecor(progress, s.def));
  const next = steps[idx];
  if (!next) return null;
  const from = idx > 0 ? (steps[idx - 1]?.need ?? 0) : 0;
  return { item: next.def, starsLeft: Math.max(0, next.need - progress.stars), from, to: next.need };
}

/**
 * Season study-day counting and UI display helpers (ADR 0016 2-2절). Pure: no React, no storage.
 * Counts distinct KST days with at least one finished round on or after `season.start` (not a streak, never decreases).
 */
import type { DecorDef } from '../data/decorSchema';
import type { SeasonDef } from '../data/seasonSchema';
import type { Progress } from './learning';
import { kstDay } from './time';

export const SEASON_DAYS_MAX = 999;

export interface SeasonCount {
  /** Total KST days with a finished round on or after season start, 0..SEASON_DAYS_MAX. */
  readonly days: number;
  /** Last counted KST day (`YYYY-MM-DD`), preventing double counting on the same day. */
  readonly last: string;
}

/**
 * Counts today's study day for every season with `start <= today` if `last < today`.
 * Called only at round end (`settleRound`). Returns the same progress object when nothing changes.
 * Ignores `showUntil`: earning continues after the home banner hides (representative decision 2026-12-05).
 */
export function countSeasonDay(progress: Progress, seasons: readonly SeasonDef[], now: Date): Progress {
  const today = kstDay(now);
  let nextMap: Record<string, SeasonCount> | null = null;

  for (const season of seasons) {
    if (season.start > today) continue;
    const prev = progress.seasonDays && Object.hasOwn(progress.seasonDays, season.id) ? progress.seasonDays[season.id] : undefined;
    if (prev !== undefined && prev.last >= today) continue;
    const days = Math.min(SEASON_DAYS_MAX, (prev?.days ?? 0) + 1);
    if (nextMap === null) nextMap = { ...progress.seasonDays };
    nextMap[season.id] = { days, last: today };
  }

  return nextMap === null ? progress : { ...progress, seasonDays: nextMap };
}

/** Study days accumulated for `seasonId` (0 when absent). */
export function seasonDaysOf(progress: Progress, seasonId: string): number {
  if (progress.seasonDays === undefined || !Object.hasOwn(progress.seasonDays, seasonId)) return 0;
  return progress.seasonDays[seasonId]?.days ?? 0;
}

/** Whether the home season gift line should be shown (`start <= today <= showUntil`). UI only. */
export function isSeasonShown(season: SeasonDef, now: Date): boolean {
  const today = kstDay(now);
  return season.start <= today && today <= season.showUntil;
}

/** Next unowned season item sorted by required `days` ascending, or null when all are collected. */
export function nextSeasonGift(
  progress: Progress,
  seasonId: string,
  catalog: readonly DecorDef[],
): { readonly item: DecorDef; readonly daysLeft: number } | null {
  const items = catalog
    .flatMap((def) => (def.source.by === 'season' && def.source.seasonId === seasonId ? [{ def, days: def.source.days }] : []))
    .sort((a, b) => a.days - b.days);
  const next = items.find((entry) => progress.items === undefined || !Object.hasOwn(progress.items, entry.def.id));
  if (!next) return null;
  const have = seasonDaysOf(progress, seasonId);
  return { item: next.def, daysLeft: Math.max(0, next.days - have) };
}

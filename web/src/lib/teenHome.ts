/** Numbers shown on the middle/high/adult home (T166b). Pure. */
import type { Progress } from './learning';

/** One round is up to 3 stars, so "today's goal" is one round (3 stars). Shown as stars, never as an age or a rank. */
export const TEEN_DAILY_STAR_GOAL = 3;

/** Words answered wrong at least as often as right: the honest "review" list (no spaced-repetition claim). */
export function reviewWordCount(progress: Progress): number {
  return Object.values(progress.words).filter((w) => w.w > 0 && w.c <= w.w).length;
}

/** How many word packs the dashboard lists (the rest stay in the elementary lists, not shown to this profile). */
export const TEEN_PACK_LIMIT = 6;

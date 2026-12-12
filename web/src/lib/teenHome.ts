/** Numbers shown on the middle/high/adult home (T166b). Pure. */
import type { Progress } from './learning';

/** One round is up to 3 stars, so "today's goal" is one round (3 stars). Shown as stars, never as an age or a rank. */
export const TEEN_DAILY_STAR_GOAL = 3;

/** Course words missed and not yet answered right on a first try: the "다시 볼 단어" count (ids saved by the course rounds). */
export function courseReviewCount(progress: Progress): number {
  return progress.courseReview?.length ?? 0;
}

/** How many word packs the dashboard lists (the rest stay in the elementary lists, not shown to this profile). */
export const TEEN_PACK_LIMIT = 6;

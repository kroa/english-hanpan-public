/**
 * The dictation "review list" (dictation-game.md 5절, ADR 0017 14-4): ids of sentences whose answer had to be shown. Pure.
 * Stored as the optional progress field `review` (oldest first, at most REVIEW_MAX). No child input is ever stored here.
 * Old word ids from the word dictation are not sentence ids: `updateReview` drops them, `pickReviewSentences` never matches them.
 */
import { isSentenceId } from '../../data/dictationSchema';
import type { Grade } from '../grade';
import type { QuestionResult } from './round';

export const REVIEW_MAX = 30;

/** Most review sentences mixed into one round: grades 1~2 one (5-sentence round), 3~6 two (6-sentence round). */
export const REVIEW_PER_ROUND: Readonly<Record<Grade, number>> = { 1: 1, 2: 1, 3: 2, 4: 2, 5: 2, 6: 2 };

/**
 * The list after a dictation round: sentences whose answer was shown are added (one already there is not added twice),
 * sentences answered without a reveal (first or second try) are removed. Only sentence results count; word results are
 * ignored. Entries that are not sentence ids (old word ids) are dropped; unknown sentence ids (another grade, retired) stay
 * and fall off the front past REVIEW_MAX like any other.
 */
export function updateReview(review: readonly string[] | undefined, results: readonly QuestionResult[]): string[] {
  let next: string[] = [];
  for (const id of review ?? []) if (isSentenceId(id) && !next.includes(id)) next.push(id);
  for (const r of results) {
    const id = r.sentenceId;
    if (id === undefined || !isSentenceId(id)) continue;
    if (r.correct) {
      next = next.filter((x) => x !== id);
    } else if (!next.includes(id)) {
      next.push(id);
    }
  }
  return next.slice(-REVIEW_MAX);
}

/**
 * Review sentences for the next round: only ids that are in `candidates` (the child's current grade, not disabled), oldest
 * first, at most `max`, each once. The list itself is never changed, so ids of another grade wait until that grade comes back.
 */
export function pickReviewSentences<T extends { readonly id: string }>(review: readonly string[] | undefined, candidates: readonly T[], max: number): T[] {
  const byId = new Map(candidates.map((s) => [s.id, s]));
  const picked: T[] = [];
  for (const id of review ?? []) {
    if (picked.length >= max) break;
    const sentence = byId.get(id);
    if (sentence && !picked.includes(sentence)) picked.push(sentence);
  }
  return picked;
}

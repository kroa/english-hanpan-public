/** The course "다시 볼 단어" list (word ids only, newest last). Pure; stored as `Progress.courseReview`. */
import { COURSE_REVIEW_ID_MAX_LENGTH, COURSE_REVIEW_MAX, UNIT_ITEM_ID_PATTERN } from '../../data/courseSchema';
import type { QuestionResult } from '../game/round';

const isStorable = (id: string): boolean => id.length <= COURSE_REVIEW_ID_MAX_LENGTH && UNIT_ITEM_ID_PATTERN.test(id);

/**
 * The list after a round: a word not answered right on the first try is added (once, at the end), a word answered right on the
 * first try is removed. Sentence results and ids that cannot be stored are ignored. The newest COURSE_REVIEW_MAX stay.
 */
export function updateCourseReview(review: readonly string[] | undefined, results: readonly QuestionResult[]): string[] {
  let next = (review ?? []).filter(isStorable);
  for (const r of results) {
    const id = r.wordId;
    if (id === undefined || !isStorable(id)) continue;
    if (r.firstTry) next = next.filter((x) => x !== id);
    else if (!next.includes(id)) next.push(id);
  }
  return next.slice(-COURSE_REVIEW_MAX);
}

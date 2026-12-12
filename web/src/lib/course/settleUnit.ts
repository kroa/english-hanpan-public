/** What a finished unit changes in the saved record (ADR 0021 5절: stars, day stat and courseDone in one save). Pure. */
import { applyAttendance } from '../attendance';
import type { RoundOutcome } from '../game/round';
import { addStars } from '../score';
import { kstDay } from '../time';
import { trimDays, type DayStat, type Progress, type WordStat } from '../learning';
import { updateCourseReview } from './courseReview';
import { recordUnitResult } from './unlock';

/** Stars, day stat, word stats, attendance and the course review list. Shared by a unit and a review round. */
function settleCommon(progress: Progress, outcome: RoundOutcome, now: Date): Progress {
  const day = kstDay(now);
  const before = progress.days[day] ?? { plays: 0, stars: 0, correct: 0, total: 0 };
  const dayStat: DayStat = {
    ...before,
    plays: before.plays + 1,
    stars: addStars(before.stars, outcome.stars),
    correct: before.correct + outcome.correct,
    total: before.total + outcome.total,
  };
  const words: Record<string, WordStat> = { ...progress.words };
  for (const r of outcome.results) {
    if (r.wordId === undefined) continue;
    const stat: WordStat = words[r.wordId] ?? { c: 0, w: 0, last: day, first: day };
    words[r.wordId] = { ...stat, c: stat.c + (r.firstTry ? 1 : 0), w: stat.w + (r.firstTry ? 0 : 1), last: day };
  }
  const attendance = applyAttendance(progress.attendance, now);
  const courseReview = updateCourseReview(progress.courseReview, outcome.results);
  return {
    ...progress,
    stars: addStars(progress.stars, outcome.stars),
    attendance,
    words,
    days: trimDays({ ...progress.days, [day]: dayStat }),
    courseReview,
  };
}

export function settleUnit(progress: Progress, courseId: string, unitId: string, outcome: RoundOutcome, now: Date): Progress {
  const settled = settleCommon(progress, outcome, now);
  return { ...settled, courseDone: recordUnitResult(progress.courseDone ?? {}, courseId, unitId, outcome.stars) };
}

/** A review round gives stars and updates the words, but never touches `courseDone` (unit progress stays as it was). */
export function settleCourseReview(progress: Progress, outcome: RoundOutcome, now: Date): Progress {
  return settleCommon(progress, outcome, now);
}

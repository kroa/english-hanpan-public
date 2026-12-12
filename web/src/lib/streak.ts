/** Streak display model for home and result (docs/design/streak-screens.md). Pure: day keys in, strings and flags out. */
import { currentStreak, attendedToday } from './attendance';
import type { GradeBand } from './grade';
import type { Attendance } from './learning';
import { kstDay } from './time';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Day key `offset` days away from `key`. */
function shiftDay(key: string, offset: number): string {
  return new Date(Date.parse(`${key}T00:00:00Z`) + offset * DAY_MS).toISOString().slice(0, 10);
}

/** 0 = Monday ... 6 = Sunday (the week starts on Monday, 정책 결정). */
function weekdayIndex(key: string): number {
  return (new Date(`${key}T00:00:00Z`).getUTCDay() + 6) % 7;
}

export const WEEKDAYS = ['월', '화', '수', '목', '금', '토', '일'] as const;

/** done = attended day, today = today not yet, today-done = today attended, empty = everything else (past gaps and days ahead alike). */
export type CellState = 'done' | 'today' | 'today-done' | 'empty';

export interface StreakView {
  /** Streak to show (kept through yesterday, 0 after a missed day). */
  readonly streak: number;
  /** Best streak, never below the shown streak. */
  readonly best: number;
  readonly attended: boolean;
  /** The 7 cells of this week, Monday first. Exactly one is today. */
  readonly cells: readonly CellState[];
  readonly todayIndex: number;
}

/** What home shows for `attendance` at `now`. Does not change storage. */
export function streakView(attendance: Attendance, now: Date): StreakView {
  const today = kstDay(now);
  const streak = currentStreak(attendance, now);
  const attended = attendedToday(attendance, now);
  const todayIndex = weekdayIndex(today);
  const monday = shiftDay(today, -todayIndex);
  // The current run ends today (attended) or yesterday (still open); only its days inside this week are filled.
  const runEnd = attended ? today : shiftDay(today, -1);
  const runStart = shiftDay(runEnd, -(streak - 1));
  const cells = Array.from({ length: 7 }, (_, i): CellState => {
    const day = shiftDay(monday, i);
    const inRun = streak > 0 && day >= runStart && day <= runEnd;
    if (day === today) return attended ? 'today-done' : 'today';
    return inRun ? 'done' : 'empty';
  });
  return { streak, best: Math.max(attendance.best, streak), attended, cells, todayIndex };
}

/** One sentence for screen readers (design 2-4 "읽기" column). */
export function streakSentence(view: StreakView): string {
  if (view.streak === 0) {
    return view.best > 0 ? `오늘 시작해요, 최고 기록 ${view.best}일` : '오늘 시작해요';
  }
  return view.attended ? `연속 ${view.streak}일, 오늘 완료` : `연속 ${view.streak}일, 오늘 한 판 하면 이어져요`;
}

/** Home wording by grade band. null = no text there for that band. */
export interface StreakHomeText {
  /** Row A text (3~4, 5~6); null for 1~2 (the number is shown instead). */
  readonly title: string | null;
  /** Right side of row A for 3~4 ("최고 5일"), null when there is none. */
  readonly bestText: string | null;
  /** Row C status line (3~4 only). */
  readonly status: string | null;
}

export function streakHomeText(band: GradeBand, view: StreakView): StreakHomeText {
  const bestText = view.best > 0 ? `최고 ${view.best}일` : null;
  if (band === '1-2') return { title: null, bestText: null, status: null };
  if (band === '3-4') {
    return {
      title: view.streak === 0 ? '새로 시작해요' : `연속 ${view.streak}일`,
      bestText,
      status: view.attended ? '오늘 완료!' : view.streak === 0 ? '오늘 한 판 하면 시작돼요' : '오늘 한 판 하면 이어져요',
    };
  }
  const head = view.streak === 0 ? '오늘 시작해요' : `연속 ${view.streak}일`;
  return { title: bestText ? `${head} · ${bestText}` : head, bestText: null, status: null };
}

/** How the finished round changed the streak (null = today was already counted, nothing to show). */
export type ResultStreakKind = 'first' | 'continue' | 'restart' | 'start';

export interface ResultStreak {
  readonly kind: ResultStreakKind;
  /** Streak now. */
  readonly streak: number;
  /** Value the chip shows before it counts up (same as `streak` unless the run continued from yesterday). */
  readonly from: number;
  /** A record: streak is above the earlier best and at least 3 (shorter runs are always "records", so no tag). */
  readonly newBest: boolean;
}

export const NEW_BEST_MIN_STREAK = 3;

/** Compares attendance before and after `applyAttendance`. Only the round that first counts today gives a result. */
export function resultStreak(before: Attendance, after: Attendance): ResultStreak | null {
  if (before.lastDay === after.lastDay || after.lastDay === null) return null;
  const streak = after.streak;
  const newBest = streak > before.best && streak >= NEW_BEST_MIN_STREAK;
  if (before.lastDay === null) return { kind: 'first', streak, from: streak, newBest };
  if (streak === before.streak + 1) return { kind: 'continue', streak, from: before.streak, newBest };
  return { kind: before.best >= 2 ? 'restart' : 'start', streak, from: streak, newBest };
}

/** Chip text by grade band (design 3-1). Null = number only (1~2학년); the screen reader label is `streakChipLabel`. */
export function streakChipText(band: GradeBand, kind: ResultStreakKind, value: number): string | null {
  if (band === '1-2') return null;
  if (kind === 'first') return band === '3-4' ? '첫 출석!' : '연속 1일';
  if (kind === 'restart') return band === '3-4' ? '다시 시작! 연속 1일' : '다시 시작 · 연속 1일';
  return band === '3-4' ? `연속 ${value}일째!` : `연속 ${value}일`;
}

/** Screen reader sentence of the chip (always the final value). */
export function streakChipLabel(result: ResultStreak): string {
  const base = `연속 ${result.streak}일째`;
  return result.newBest ? `${base}, 새 최고 기록` : base;
}

/**
 * Weekly report for the parent corner (ADR 0015 3절). Computed from the saved record every time, never stored.
 * Pure: the screen only shows the result. Weeks run Monday to Sunday in KST (lib/time weekStart).
 */
import { GAME_IDS, type GameId } from '../game/gameIds';
import { currentStreak } from '../attendance';
import type { Progress } from '../learning';
import { addDays, kstDay, weekStart } from '../time';

/** Words shown by name in the report (명세 4절 2번). */
export const REPORT_WORD_SAMPLE = 5;

export interface GameWeekStat {
  readonly game: GameId;
  /** Finished rounds, summed over the days that carry per-game data. */
  readonly plays: number;
  readonly correct: number;
  readonly total: number;
  /** 0..1, or null when no question was recorded. */
  readonly accuracy: number | null;
}

export interface WeeklyReport {
  /** Monday of this week, KST day key. */
  readonly weekStart: string;
  /** Days with at least one finished round this week (0..7). */
  readonly learnedDays: number;
  /** Attendance streak as of `now` (0 once a day is missed). */
  readonly streak: number;
  /** Words first seen this week. Words recorded before `first` existed are never counted. */
  readonly newWordCount: number;
  /** Up to REPORT_WORD_SAMPLE ids of them, newest first (ties by id). */
  readonly newWordIds: readonly string[];
  /** Only games with data this week, in GAME_IDS order. Days recorded before `g` existed add nothing here. */
  readonly games: readonly GameWeekStat[];
  readonly plays: number;
  /** This week's first-try accuracy 0..1 from the day totals (does not depend on `g`); null with no question. */
  readonly accuracy: number | null;
  /** Last week's accuracy; null when last week has no recorded question. */
  readonly lastWeekAccuracy: number | null;
  /** accuracy - lastWeekAccuracy in 0..1 units; null unless both weeks have one. */
  readonly accuracyChange: number | null;
  /** Stars earned this week (day totals) and stickers earned this week. */
  readonly stars: number;
  readonly stickers: number;
  /** True when no round was finished this week: show "이번 주 첫 놀이를 기다리고 있어요". */
  readonly empty: boolean;
}

const ratio = (correct: number, total: number): number | null => (total > 0 ? correct / total : null);

export function buildWeeklyReport(progress: Progress, now: Date): WeeklyReport {
  const today = kstDay(now);
  const start = weekStart(today);
  const end = addDays(start, 6);
  const lastStart = addDays(start, -7);
  const lastEnd = addDays(start, -1);
  const inThisWeek = (day: string) => day >= start && day <= end;

  let learnedDays = 0;
  let plays = 0;
  let correct = 0;
  let total = 0;
  let stars = 0;
  let lastCorrect = 0;
  let lastTotal = 0;
  const perGame = new Map<GameId, { plays: number; correct: number; total: number }>();
  for (const [day, stat] of Object.entries(progress.days)) {
    if (day >= lastStart && day <= lastEnd) {
      lastCorrect += stat.correct;
      lastTotal += stat.total;
      continue;
    }
    if (!inThisWeek(day)) continue;
    if (stat.plays > 0) learnedDays += 1;
    plays += stat.plays;
    correct += stat.correct;
    total += stat.total;
    stars += stat.stars;
    for (const game of GAME_IDS) {
      const g = stat.g?.[game];
      if (!g) continue;
      const sum = perGame.get(game) ?? { plays: 0, correct: 0, total: 0 };
      perGame.set(game, { plays: sum.plays + g.p, correct: sum.correct + g.c, total: sum.total + g.t });
    }
  }

  const fresh = Object.entries(progress.words)
    .filter(([, w]) => w.first !== undefined && inThisWeek(w.first))
    .sort(([idA, a], [idB, b]) => (b.first as string).localeCompare(a.first as string) || idA.localeCompare(idB));

  const accuracy = ratio(correct, total);
  const lastWeekAccuracy = ratio(lastCorrect, lastTotal);
  const games: GameWeekStat[] = [];
  for (const game of GAME_IDS) {
    const sum = perGame.get(game);
    if (sum) games.push({ game, ...sum, accuracy: ratio(sum.correct, sum.total) });
  }
  const stickers = Object.values(progress.stickers ?? {}).filter(inThisWeek).length;

  return {
    weekStart: start,
    learnedDays,
    streak: currentStreak(progress.attendance, now),
    newWordCount: fresh.length,
    newWordIds: fresh.slice(0, REPORT_WORD_SAMPLE).map(([id]) => id),
    games,
    plays,
    accuracy,
    lastWeekAccuracy,
    accuracyChange: accuracy !== null && lastWeekAccuracy !== null ? accuracy - lastWeekAccuracy : null,
    stars,
    stickers,
    empty: plays === 0,
  };
}

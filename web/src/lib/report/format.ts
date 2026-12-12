/** Wording and numbers of the weekly report screen (pure, so the edges are testable). */
import type { GameId } from '../game/gameIds';
import { addDays } from '../time';

export const GAME_LABEL: Readonly<Record<GameId, string>> = {
  listen: '듣고 그림 고르기',
  spelling: '철자 퍼즐',
  dictation: '듣고 받아쓰기',
};

/** 0..1 -> "92%" (rounded to a whole percent). */
export function percent(value: number): string {
  return `${String(Math.round(value * 100))}%`;
}

/** Accuracy change in 0..1 units -> "+4%p", "-3%p", "변화 없음" (whole percentage points, so +0.4 points reads as no change). */
export function changeLabel(delta: number): string {
  const points = Math.round(delta * 100);
  if (points === 0) return '변화 없음';
  return `${points > 0 ? '+' : '-'}${String(Math.abs(points))}%p`;
}

/** "12.1 ~ 12.7" for the week that starts on `weekStart` (Monday). */
export function weekRangeLabel(weekStart: string): string {
  const short = (day: string) => `${String(Number(day.slice(5, 7)))}.${String(Number(day.slice(8, 10)))}`;
  return `${short(weekStart)} ~ ${short(addDays(weekStart, 6))}`;
}

/** Fill of the "이번 주 출석 N/7일" bar: learned days over 7, kept inside 0..1. */
export function attendanceFraction(learnedDays: number): number {
  return Math.min(1, Math.max(0, learnedDays / 7));
}

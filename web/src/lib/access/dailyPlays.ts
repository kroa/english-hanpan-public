/**
 * Free plan: plays per child per KST day (first-game-flow.md 4-3, 정책 결정 2번). Pure.
 * - Counted per profile; the caller keeps one Usage per profile (storage key per profile id).
 * - Only finished rounds count (result screen opened). A quit round is never recorded.
 * - Decided when a round starts: with FREE_DAILY_PLAYS finished today, the 4th start is refused.
 * - A new KST day starts from 0.
 * - With limits off (config.ts) nothing is refused; plays are still counted by recordPlayFinished.
 */
import { kstDay } from '../time';
import { ACCESS_LIMITS_ENABLED } from './config';

/** The only place the daily limit is set. A hypothesis, to be tuned after launch. */
export const FREE_DAILY_PLAYS = 3;

export interface Usage {
  /** KST day key of `plays`; '' before the first finished round. */
  readonly day: string;
  /** Finished rounds on `day`. */
  readonly plays: number;
}

export const EMPTY_USAGE: Usage = { day: '', plays: 0 };

/** Finished rounds today; 0 when the stored day is another day. */
export function playsToday(usage: Usage, now: Date): number {
  return usage.day === kstDay(now) ? Math.max(0, usage.plays) : 0;
}

/** Rounds left today, never below 0 (home: "오늘 N판 남았어요"). */
export function playsLeftToday(usage: Usage, now: Date, limitsEnabled = ACCESS_LIMITS_ENABLED): number {
  if (!limitsEnabled) return FREE_DAILY_PLAYS;
  return Math.max(0, FREE_DAILY_PLAYS - playsToday(usage, now));
}

/** Checked when a round starts. A round already in progress is always allowed to finish. */
export function canStartPlay(usage: Usage, now: Date, limitsEnabled = ACCESS_LIMITS_ENABLED): boolean {
  if (!limitsEnabled) return true;
  return playsToday(usage, now) < FREE_DAILY_PLAYS;
}

/** Call once when a round is finished (result screen opens). Resets to 1 on a new day. */
export function recordPlayFinished(usage: Usage, now: Date): Usage {
  return { day: kstDay(now), plays: playsToday(usage, now) + 1 };
}

/** True when the round just finished was the last free one today (result: "오늘 3판 완료!"). */
export function isLastPlayToday(usage: Usage, now: Date, limitsEnabled = ACCESS_LIMITS_ENABLED): boolean {
  if (!limitsEnabled) return false;
  return playsToday(usage, now) >= FREE_DAILY_PLAYS;
}

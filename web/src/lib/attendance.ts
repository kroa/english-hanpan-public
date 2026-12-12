/** Streak of attending days (명세 streak-stickers 3절). KST day keys only; pure, no storage. */
import type { Attendance } from './learning';
import { kstDay } from './time';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from day key `from` to day key `to` (negative when `to` is earlier). */
function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/**
 * Counts today's finished round as attendance (call once when the result screen opens).
 * Same KST day: unchanged. Next day: streak + 1. Gap of 2+ days: streak restarts at 1, best is kept.
 * Today earlier than lastDay (device clock moved back): unchanged, never lowered. Returns the same object when unchanged.
 */
export function applyAttendance(attendance: Attendance, now: Date): Attendance {
  const today = kstDay(now);
  const { lastDay } = attendance;
  if (lastDay === null) return { lastDay: today, streak: 1, best: Math.max(attendance.best, 1) };
  const gap = daysBetween(lastDay, today);
  if (gap <= 0) return attendance;
  const streak = gap === 1 ? attendance.streak + 1 : 1;
  return { lastDay: today, streak, best: Math.max(attendance.best, streak) };
}

/** Streak to show on home: kept through yesterday (today's round continues it), 0 once a day was missed. Does not change storage. */
export function currentStreak(attendance: Attendance, now: Date): number {
  if (attendance.lastDay === null) return 0;
  return daysBetween(attendance.lastDay, kstDay(now)) <= 1 ? attendance.streak : 0;
}

/** True when today's (KST) round already counted. */
export function attendedToday(attendance: Attendance, now: Date): boolean {
  return attendance.lastDay === kstDay(now);
}

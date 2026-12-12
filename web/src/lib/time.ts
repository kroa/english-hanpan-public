/** Korean calendar day (KST, UTC+9, no daylight saving). The one place dates become day keys (ADR 0009 4절). Pure. */

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** Day key pattern `YYYY-MM-DD`. */
export const DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** KST date of `now` as `YYYY-MM-DD`. Midnight KST (= 15:00 UTC) starts a new day. */
export function kstDay(now: Date): string {
  const ms = now.getTime();
  if (!Number.isFinite(ms)) {
    throw new RangeError('kstDay needs a valid date');
  }
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

/** True for a real calendar day key such as `2026-11-22` (not `2026-02-30`). */
export function isDayKey(value: unknown): value is string {
  if (typeof value !== 'string' || !DAY_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Monday (KST week start) of the week that holds `day`, as a day key. Weeks run Monday to Sunday (ADR 0015 3절). */
export function weekStart(day: string): string {
  if (!isDayKey(day)) throw new RangeError('weekStart needs a day key');
  const date = new Date(`${day}T00:00:00Z`);
  const sinceMonday = (date.getUTCDay() + 6) % 7;
  return addDays(day, -sinceMonday);
}

/** `day` moved by `n` calendar days (negative = earlier). */
export function addDays(day: string, n: number): string {
  if (!isDayKey(day)) throw new RangeError('addDays needs a day key');
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10);
}

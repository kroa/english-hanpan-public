/** Small text helpers for the sticker book (T16c). Pure. */

/** "2026-11-23" → "11월 23일". */
export function stickerDayLabel(day: string): string {
  const [, month, date] = day.split('-');
  return `${String(Number(month))}월 ${String(Number(date))}일`;
}

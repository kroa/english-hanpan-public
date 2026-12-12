/** Session memory between the result screen, the sticker book and home (T16, like home/attendanceFlag.ts). */
const justEarned = new Set<string>();
const focusInBook = new Map<string, readonly string[]>();

/** A finished round earned stickers: home bumps its sticker button once. */
export function markStickersJustEarned(profileId: string, ids: readonly string[]): void {
  if (ids.length > 0) justEarned.add(profileId);
}

/** True once after `markStickersJustEarned`, then false again. */
export function consumeStickersJustEarned(profileId: string): boolean {
  return justEarned.delete(profileId);
}

/** "도감에서 보기": the book scrolls to these cells once. */
export function markBookFocus(profileId: string, ids: readonly string[]): void {
  focusInBook.set(profileId, ids);
}

export function consumeBookFocus(profileId: string): readonly string[] {
  const ids = focusInBook.get(profileId) ?? [];
  focusInBook.delete(profileId);
  return ids;
}

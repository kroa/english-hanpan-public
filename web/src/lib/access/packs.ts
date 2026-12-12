/**
 * Which packs are open on the free plan (ADR 0008 2절: the policy lives here, never in the data). Pure.
 * One free pack per grade (ADR 0012); every other pack shows "부모님과 함께 열어요" until T22 (이용권).
 */
import type { Grade } from '../grade';
import { ACCESS_LIMITS_ENABLED } from './config';

export const FREE_PACK_IDS: Readonly<Record<Grade, readonly string[]>> = {
  1: ['g1-animals'],
  2: ['g2-food'],
  3: ['g3-school'],
  4: ['g4-town'],
  5: ['g5-transport'],
  6: ['g6-nature'],
};

/** Open for this child: a free pack of the child's own grade. With limits off (test period) every pack is open. */
export function isPackOpen(packId: string, grade: Grade, limitsEnabled = ACCESS_LIMITS_ENABLED): boolean {
  if (!limitsEnabled) return true;
  return FREE_PACK_IDS[grade].includes(packId);
}

/** The free pack the home screen recommends for a grade. */
export function freePackFor(grade: Grade): string {
  const id = FREE_PACK_IDS[grade][0];
  if (id === undefined) throw new Error(`no free pack for grade ${grade}`);
  return id;
}

/**
 * "오늘의 한 판": rotates through the child's own grade packs that are open, in catalog order, so the pack
 * changes after every finished round instead of repeating (정책 결정). Computed from `lastPackId`
 * alone (no new stored field). `gradePackIds` is the grade's pack ids in catalog order; when it is omitted
 * (or holds no open pack, or the last pack is not in it) the grade's free pack is used. With limits on only
 * the free pack is open, so the result is always that one pack.
 */
export function todayPackId(
  lastPackId: string | undefined,
  grade: Grade,
  limitsEnabled = ACCESS_LIMITS_ENABLED,
  gradePackIds: readonly string[] = [],
): string {
  const open = gradePackIds.filter((id) => isPackOpen(id, grade, limitsEnabled));
  if (open.length === 0) return freePackFor(grade);
  const at = lastPackId === undefined ? -1 : open.indexOf(lastPackId);
  // Never played (or the last pack is gone/locked): start at the first open pack, the free pack when it is open.
  if (at === -1) return open.includes(freePackFor(grade)) ? freePackFor(grade) : (open[0] as string);
  return open[(at + 1) % open.length] as string;
}

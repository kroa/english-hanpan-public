/**
 * Sticker awarding and the sticker book's view of progress (명세 streak-stickers 5절, ADR 0009 T16 개정 메모).
 * Pure: no React, no storage. The catalog is passed in, so tests use a small fixed one.
 */
import { gradeOfPackId } from '../data/schema';
import type { StickerCondition, StickerDef, StickerSet } from '../data/stickerSchema';
import type { Progress } from './learning';
import type { Grade } from './grade';
import { isDayKey, kstDay } from './time';

/** Most ids kept in `unseen` (parser rejects more). */
export const UNSEEN_MAX = 64;

export interface StickerRound {
  readonly packId: string;
  /** Stars of this round, 0..3. */
  readonly stars: number;
  /** The round with this pack was played to the end (정책 결정: 결과 화면 도달, 별 수 무관). */
  readonly packComplete: boolean;
}

export interface StickerAward {
  readonly progress: Progress;
  /** Newly earned ids, in catalog order. */
  readonly earned: readonly string[];
}

/**
 * 정책 결정 (stickers-v1.md, 2026-11-24): "팩을 처음 끝까지 마침" = a round with that pack reached the result screen.
 * A round counts as played to the end when every question has an answer; a round left in the middle never gets here.
 */
export function isPackComplete(outcome: { readonly total: number; readonly results: readonly unknown[] }): boolean {
  return outcome.total > 0 && outcome.results.length >= outcome.total;
}

/** Whether a condition holds now (progress already has this round and today's attendance applied). */
function conditionMet(condition: StickerCondition, progress: Progress, round: StickerRound): boolean {
  switch (condition.kind) {
    case 'firstRound':
      // Called only after a finished round, so this always holds; written as state so a wiped sticker comes back.
      return progress.attendance.lastDay !== null;
    case 'streak':
      return progress.attendance.best >= condition.days;
    case 'stars':
      return progress.stars >= condition.total;
    case 'perfect':
      return round.stars >= 3;
    case 'pack':
      return round.packComplete && round.packId === condition.packId;
    case 'treasure':
      return false;
  }
}

/** Adds ids to the front-to-back unseen list without duplicates, keeping the newest UNSEEN_MAX. */
export function addUnseen(unseen: readonly string[] | undefined, ids: readonly string[]): string[] {
  const kept = (unseen ?? []).filter((id) => !ids.includes(id));
  return [...kept, ...ids].slice(-UNSEEN_MAX);
}

/**
 * Judges every condition against the current state and gives each sticker not owned yet (no duplicates, several at
 * once). progress must already include applyRound + applyAttendance. Because it re-judges state (not events),
 * stickers an older app tab wiped come back on the next round (except "perfect", which needs that round).
 * Returns the same progress object when nothing is earned.
 */
export function awardStickers(progress: Progress, round: StickerRound, catalog: readonly StickerDef[], now: Date): StickerAward {
  const owned = progress.stickers ?? {};
  const earned = [...catalog]
    .filter((def) => def.set === 'basic')
    .sort((a, b) => a.order - b.order)
    .filter((def) => !Object.hasOwn(owned, def.id) && conditionMet(def.condition, progress, round))
    .map((def) => def.id);
  if (earned.length === 0) return { progress, earned };
  const day = kstDay(now);
  const stickers: Record<string, string> = { ...owned };
  for (const id of earned) stickers[id] = day;
  return { progress: { ...progress, stickers, unseen: addUnseen(progress.unseen, earned) }, earned };
}

/**
 * The "이미 모은 스티커" line (treasure-bonus.md 15-4, ADR 0013 6절): only when this round earned nothing new, the first
 * basic sticker (catalog order) whose condition is made by the round itself ("perfect", "pack") and that is already owned.
 * Cumulative conditions (stars, streak, firstRound) are never meant. `progress` is the state after the round.
 */
export function ownedAgainSticker(
  progress: Progress,
  round: StickerRound,
  catalog: readonly StickerDef[],
  earned: readonly string[],
): StickerDef | null {
  if (earned.length > 0) return null;
  const owned = progress.stickers ?? {};
  const found = [...catalog]
    .filter((def) => def.set === 'basic' && (def.condition.kind === 'perfect' || def.condition.kind === 'pack'))
    .sort((a, b) => a.order - b.order)
    .find((def) => Object.hasOwn(owned, def.id) && conditionMet(def.condition, progress, round));
  return found ?? null;
}

export interface OwnedSticker {
  readonly def: StickerDef;
  /** KST day it was earned, or null while still an empty slot. */
  readonly day: string | null;
}

/** Every sticker of a set in catalog order with its earned day (unknown ids in storage are ignored). */
export function ownedStickers(progress: Progress, catalog: readonly StickerDef[], set: StickerSet): readonly OwnedSticker[] {
  const owned = progress.stickers ?? {};
  return [...catalog]
    .filter((def) => def.set === set)
    .sort((a, b) => a.order - b.order)
    .map((def) => {
      const day = Object.hasOwn(owned, def.id) ? owned[def.id] : undefined;
      return { def, day: day !== undefined && isDayKey(day) ? day : null };
    });
}

/** An empty slot of a pack sticker that belongs to another grade (hidden in the book, grade-screens.md 5절). */
function isOtherGradeSlot(item: OwnedSticker, grade: Grade): boolean {
  if (item.day !== null || item.def.condition.kind !== 'pack') return false;
  const packGrade = gradeOfPackId(item.def.condition.packId);
  return packGrade !== null && packGrade !== grade;
}

/**
 * What the book shows for a child of this grade: every sticker already earned (any grade), every empty slot except the
 * pack stickers of other grades. Catalog order is kept.
 */
export function visibleStickers(list: readonly OwnedSticker[], grade: Grade): readonly OwnedSticker[] {
  return list.filter((item) => !isOtherGradeSlot(item, grade));
}

/** Empty slots of this grade's own pack stickers ("4학년 스티커 3칸이 비어 있어요"). */
export function emptyGradeSlots(list: readonly OwnedSticker[], grade: Grade): number {
  return list.filter((i) => i.day === null && i.def.condition.kind === 'pack' && gradeOfPackId(i.def.condition.packId) === grade).length;
}

/** Earned catalog stickers of a set ("7 / 12"). */
export function ownedCount(progress: Progress, catalog: readonly StickerDef[], set: StickerSet): number {
  return ownedStickers(progress, catalog, set).filter((s) => s.day !== null).length;
}

/** Unseen ids that are catalog stickers the child owns (what gets a "새" dot). */
export function unseenStickerIds(progress: Progress, catalog: readonly StickerDef[]): readonly string[] {
  const owned = progress.stickers ?? {};
  const known = new Set(catalog.map((d) => d.id));
  return (progress.unseen ?? []).filter((id) => known.has(id) && Object.hasOwn(owned, id));
}

/** True while the home button should carry the "새" dot. */
export function hasUnseen(progress: Progress, catalog: readonly StickerDef[]): boolean {
  return unseenStickerIds(progress, catalog).length > 0;
}

/**
 * Takes ids off the unseen list (sticker-screens.md 3-2: a sticker's dot goes when its big view opens); all of them when
 * `ids` is omitted. Returns the same object when nothing changes, so callers can skip the save.
 */
export function markSeen(progress: Progress, ids?: readonly string[]): Progress {
  const unseen = progress.unseen;
  if (!unseen || unseen.length === 0) return progress;
  const next = ids === undefined ? [] : unseen.filter((id) => !ids.includes(id));
  return next.length === unseen.length ? progress : { ...progress, unseen: next };
}

/** Fixed tilt in degrees for a sticker id, within ±maxDeg (same angle after every reload). */
export function stickerTilt(id: string, maxDeg: number): number {
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + (ch.codePointAt(0) ?? 0)) >>> 0;
  const unit = (hash % 1001) / 1000; // 0..1
  return Math.round((unit * 2 - 1) * maxDeg * 10) / 10;
}

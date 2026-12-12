/**
 * Treasure boxes (decorate-v2.md 1절, ADR 0016 1절, ADR 0013 4·5절). Pure: no React, no storage, no randomness.
 * Content alternates by parity of k = owned treasure stickers + owned box decor items (k even -> sticker, k odd -> item
 * by box.order; when one side is exhausted, the other is given). Because parity depends only on owned counts, the box
 * still needs no kind in storage. Nothing here knows about the access pass: free and paid children get the same boxes.
 */
import type { DecorDef } from '../data/decorSchema';
import type { StickerDef } from '../data/stickerSchema';
import { giveItems } from './decor';
import type { Progress } from './learning';
import { addUnseen } from './stickers';
import { kstDay } from './time';

/** Boxes that can be made on one KST day, all games together (hypothesis, tune after launch). */
export const BOX_DAILY_MAX = 3;
/** Unopened boxes kept (hypothesis). */
export const BOX_PENDING_MAX = 3;
/** A run of this many first-try answers makes the "활약 상자". */
export const ACTIVE_RUN = 5;
/** One round makes at most this many boxes (one of each kind). */
export const BOX_ROUND_MAX = 2;

/** "활약 상자" (perfect round or a run of ACTIVE_RUN) and "완주 상자" (first finished round of the day). */
export type BoxKind = 'active' | 'finish';

export interface TreasureState {
  /** KST day `YYYY-MM-DD` of `boxes`. On another day `boxes` reads as 0. */
  readonly day: string;
  /** Boxes made on `day` (made, not opened), 0..BOX_DAILY_MAX. */
  readonly boxes: number;
  /** Boxes not opened yet, 0..BOX_PENDING_MAX. Kept across days. */
  readonly pending: number;
}

export interface BoxRound {
  /** No round was finished today before this one (days[today].plays was 0). */
  readonly firstFinishToday: boolean;
  readonly perfect: boolean;
  readonly bestRun: number;
}

export interface BoxGrant {
  readonly progress: Progress;
  /** Boxes made now, in opening order (active first). */
  readonly granted: readonly BoxKind[];
  /** The conditions allowed a box but nothing is left in it: show only a Mongle praise (no number, no apology). */
  readonly praise: boolean;
}

export type BoxContent =
  | { readonly kind: 'sticker'; readonly def: StickerDef }
  | { readonly kind: 'item'; readonly def: DecorDef };

const treasureDefs = (stickers: readonly StickerDef[]) =>
  [...stickers].filter((d) => d.set === 'treasure').sort((a, b) => a.order - b.order);

const boxDefs = (decor: readonly DecorDef[]): readonly DecorDef[] =>
  decor
    .flatMap((def) => (def.source.by === 'box' ? [{ def, order: def.source.order }] : []))
    .sort((a, b) => a.order - b.order)
    .map((x) => x.def);

/** Boxes made today (the stored count only counts on its own day). */
export function boxesToday(progress: Progress, now: Date): number {
  const t = progress.treasure;
  return t && t.day === kstDay(now) ? t.boxes : 0;
}

/** Unopened boxes. */
export function pendingBoxes(progress: Progress): number {
  return progress.treasure?.pending ?? 0;
}

/** Missing treasure stickers + missing box decor items − unopened boxes (never below 0). */
export function treasureLeft(progress: Progress, stickers: readonly StickerDef[], decor: readonly DecorDef[]): number {
  const ownedStickers = progress.stickers ?? {};
  const ownedItems = progress.items ?? {};
  const missingStickers = treasureDefs(stickers).filter((d) => !Object.hasOwn(ownedStickers, d.id)).length;
  const missingItems = boxDefs(decor).filter((d) => !Object.hasOwn(ownedItems, d.id)).length;
  return Math.max(0, missingStickers + missingItems - pendingBoxes(progress));
}

/**
 * k = owned treasure stickers + owned box items (only catalog items with source.by === 'box').
 * k even -> first missing treasure sticker; k odd -> first missing box item by box.order.
 * When one side is exhausted, returns the remaining side; when both are exhausted, returns null.
 */
export function nextBoxContent(
  progress: Progress,
  stickers: readonly StickerDef[],
  decor: readonly DecorDef[],
): BoxContent | null {
  const ownedStickers = progress.stickers ?? {};
  const ownedItems = progress.items ?? {};
  const tDefs = treasureDefs(stickers);
  const bDefs = boxDefs(decor);
  const missingStickers = tDefs.filter((d) => !Object.hasOwn(ownedStickers, d.id));
  const missingItems = bDefs.filter((d) => !Object.hasOwn(ownedItems, d.id));
  const nextSticker = missingStickers[0] ?? null;
  const nextItem = missingItems[0] ?? null;
  if (!nextSticker && !nextItem) return null;
  if (!nextSticker && nextItem) return { kind: 'item', def: nextItem };
  if (!nextItem && nextSticker) return { kind: 'sticker', def: nextSticker };
  if (!nextSticker || !nextItem) return null;
  const k = tDefs.length - missingStickers.length + (bDefs.length - missingItems.length);
  return k % 2 === 0 ? { kind: 'sticker', def: nextSticker } : { kind: 'item', def: nextItem };
}

/** Which boxes this round's conditions ask for, "활약" first. */
export function boxCandidates(round: BoxRound): readonly BoxKind[] {
  const list: BoxKind[] = [];
  if (round.perfect || round.bestRun >= ACTIVE_RUN) list.push('active');
  if (round.firstFinishToday) list.push('finish');
  return list;
}

/**
 * Makes the boxes of a finished round and saves them as `pending`. At most 2 (one "활약", one "완주"), within today's
 * room (BOX_DAILY_MAX), the shelf's room (BOX_PENDING_MAX) and what is left to give. Cuts from the back, so with one
 * place left the "활약 상자" is the one made. A box that does not fit the daily or shelf limit is dropped quietly;
 * `praise` is true only when contents ran out.
 */
export function grantBoxes(
  progress: Progress,
  round: BoxRound,
  stickers: readonly StickerDef[],
  decor: readonly DecorDef[],
  now: Date,
): BoxGrant {
  const candidates = boxCandidates(round);
  const dailyRoom = Math.max(0, BOX_DAILY_MAX - boxesToday(progress, now));
  const shelfRoom = Math.max(0, BOX_PENDING_MAX - pendingBoxes(progress));
  const wanted = Math.min(candidates.length, dailyRoom, shelfRoom);
  const count = Math.min(wanted, treasureLeft(progress, stickers, decor));
  const praise = count < wanted;
  if (count === 0) return { progress, granted: [], praise };
  const treasure: TreasureState = {
    day: kstDay(now),
    boxes: boxesToday(progress, now) + count,
    pending: pendingBoxes(progress) + count,
  };
  return { progress: { ...progress, treasure }, granted: candidates.slice(0, count), praise };
}

/**
 * Opens one box: gives `nextBoxContent` (sticker into `stickers` + `unseen`, or box item via `giveItems`), lowers
 * `pending` by 1. When nothing is left to give, `pending` still lowers and `content` is null (Mongle praise).
 * Nothing changes while `pending` is 0.
 */
export function openBox(
  progress: Progress,
  stickers: readonly StickerDef[],
  decor: readonly DecorDef[],
  now: Date,
): { readonly progress: Progress; readonly content: BoxContent | null } {
  const treasure = progress.treasure;
  if (!treasure || treasure.pending <= 0) return { progress, content: null };
  const content = nextBoxContent(progress, stickers, decor);
  const next: TreasureState = { ...treasure, pending: treasure.pending - 1 };
  if (!content) return { progress: { ...progress, treasure: next }, content: null };
  if (content.kind === 'sticker') {
    const nextStickers = { ...progress.stickers, [content.def.id]: kstDay(now) };
    return {
      progress: { ...progress, treasure: next, stickers: nextStickers, unseen: addUnseen(progress.unseen, [content.def.id]) },
      content,
    };
  }
  return { progress: giveItems({ ...progress, treasure: next }, [content.def], now), content };
}

/**
 * Sticker catalog types (ADR 0009 T16 개정 메모). Types and the id pattern only: no runtime logic here.
 * Names, hints and cheers are children's text from docs/content/stickers-v1.md.
 */
import type { GradeBand } from '../lib/grade';

/** Permanent sticker id, unique across every set; never renamed or reused. */
export const STICKER_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

export type StickerSet = 'basic' | 'treasure';

export type StickerCondition =
  | { readonly kind: 'firstRound' } // 첫 판 완료
  | { readonly kind: 'streak'; readonly days: number } // attendance.best >= days
  | { readonly kind: 'stars'; readonly total: number } // progress.stars >= total
  | { readonly kind: 'perfect' } // 이번 판 별 3개
  | { readonly kind: 'pack'; readonly packId: string } // 이번 판 팩 = packId 이고 packComplete
  | { readonly kind: 'treasure' }; // 조건 지급 없음 (T102 상자 순서로만)

/** One line per grade band. */
export type BandText = Readonly<Record<GradeBand, string>>;

export interface StickerDef {
  readonly id: string;
  readonly set: StickerSet;
  /** Order inside its set (도감 칸 순서, 지급 순서). */
  readonly order: number;
  /** One emoji, stored exactly (variation selectors kept, e.g. 🗺️). */
  readonly emoji: string;
  readonly condition: StickerCondition;
  /** Name shown on the sticker (표 1). */
  readonly name: string;
  /** Empty-slot hint "~하면 받아요" (표 2). */
  readonly hint: BandText;
  /** One-line cheer at the moment it is earned (표 3). */
  readonly cheer: BandText;
}

export interface StickerCatalogJson {
  readonly schemaVersion: 1;
  readonly stickers: readonly StickerDef[];
}

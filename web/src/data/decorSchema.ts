/**
 * Decor catalog types (ADR 0014 1절, docs/content/decor-items-v1.md). Types and the id pattern only: no runtime logic here.
 */
import type { GradeBand } from '../lib/grade';
import type { BandText } from './stickerSchema';

/** Permanent item id, unique across the catalog; never renamed or reused. */
export const DECOR_ID_PATTERN = /^[a-z0-9-]{1,32}$/;

export type WearSlot = 'head' | 'face' | 'neck' | 'hand';
export type RoomKind = 'bg' | 'furniture' | 'wall' | 'floor';
export type DecorKind = WearSlot | RoomKind;

export const WEAR_SLOTS: readonly WearSlot[] = ['head', 'face', 'neck', 'hand'];
export const ROOM_KINDS: readonly RoomKind[] = ['bg', 'furniture', 'wall', 'floor'];

export type DecorSource =
  /** The cream room: never stored, always owned. */
  | { readonly by: 'default' }
  /** Star milestone `step` 1..20; `stars` is the total needed per grade band (strictly rising with step). */
  | { readonly by: 'stars'; readonly step: number; readonly stars: Readonly<Record<GradeBand, number>> }
  /** Sticker set: `need` of the listed sticker ids (named one by one, never inferred). */
  | { readonly by: 'set'; readonly stickers: readonly string[]; readonly need: number }
  /** Treasure box (2nd release): `order` 1..11. */
  | { readonly by: 'box'; readonly order: number }
  /** Season study days (ADR 0016 2절): total distinct KST study days since season start. */
  | { readonly by: 'season'; readonly seasonId: string; readonly days: number };

export type DecorArt =
  /** File: wear assets/mascot/wear/<id>.svg, room assets/decor/<id>.svg. */
  | { readonly type: 'svg' }
  /** Room furniture and props only. */
  | { readonly type: 'emoji'; readonly emoji: string };

export interface DecorDef {
  readonly id: string;
  readonly kind: DecorKind;
  /** Order inside its kind (closet and room lists). */
  readonly order: number;
  readonly art: DecorArt;
  /** Name and alt text. */
  readonly name: string;
  /** English word shown from grade 3; absent when no word fits. Not used for scoring. */
  readonly english?: string;
  /** "~하면 받아요" hint per grade band; no rarity, price or probability wording. */
  readonly hint: BandText;
  readonly source: DecorSource;
}

export interface DecorCatalogJson {
  readonly schemaVersion: 1;
  readonly items: readonly DecorDef[];
}

export const isWearSlot = (kind: DecorKind): kind is WearSlot => (WEAR_SLOTS as readonly string[]).includes(kind);

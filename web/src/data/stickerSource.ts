/**
 * Bundled sticker catalog (ADR 0009 T16 개정 메모). The JSON is checked by stickers.test.ts in CI, so this only
 * narrows its type. lib/ must not import this file (lib/stickers.ts takes the catalog as an argument).
 */
import stickersJson from './stickers.json';
import type { StickerCatalogJson, StickerDef } from './stickerSchema';

const catalog = stickersJson as unknown as StickerCatalogJson;

/** Every sticker, sorted by set then order (도감 칸 순서). */
export const STICKER_CATALOG: readonly StickerDef[] = [...catalog.stickers].sort(
  (a, b) => (a.set === b.set ? a.order - b.order : a.set === 'basic' ? -1 : 1),
);

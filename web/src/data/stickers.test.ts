/** Checks the real stickers.json (ADR 0009 T16 개정 메모, docs/content/stickers-v1.md). */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { GRADE_BANDS } from '../lib/grade';
import { emptyProgress, type Progress } from '../lib/learning';
import { awardStickers, type StickerRound } from '../lib/stickers';
import { STICKER_ID_PATTERN, type StickerCatalogJson } from './stickerSchema';
import { STICKER_CATALOG } from './stickerSource';

const read = (rel: string): unknown => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const file = read('./stickers.json') as StickerCatalogJson;
const packIds = new Set((read('./catalog.json') as { packs: { id: string }[] }).packs.map((p) => p.id));
const isPositiveInt = (n: unknown) => typeof n === 'number' && Number.isSafeInteger(n) && n > 0;

const NOW = new Date('2026-11-22T03:00:00Z');
const DAY = '2026-11-22';
const roundOf = (over: Partial<StickerRound>): StickerRound => ({ packId: 'g2-food', stars: 1, packComplete: true, ...over });
const state = (owned: readonly string[]): Progress => ({
  ...emptyProgress(),
  attendance: { lastDay: DAY, streak: 1, best: 1 },
  stickers: Object.fromEntries(owned.map((id) => [id, '2026-11-01'])),
});

describe('stickers.json', () => {
  it('has schemaVersion 1 and the 12 stickers of stickers-v1.md first, in order', () => {
    expect(file.schemaVersion).toBe(1);
    expect(STICKER_CATALOG.filter((d) => d.set === 'basic').map((d) => d.id).slice(0, 12)).toEqual([
      'first-game',
      'streak-3',
      'streak-7',
      'streak-14',
      'streak-30',
      'stars-10',
      'stars-30',
      'stars-100',
      'perfect',
      'pack-animals',
      'pack-food',
      'pack-places',
    ]);
  });

  it('has 29 basic stickers: 9 non-pack + one per pack, pack stickers in order 10..29', () => {
    const basic = STICKER_CATALOG.filter((d) => d.set === 'basic');
    expect(basic).toHaveLength(29);
    expect(packIds.size).toBe(20);
    expect(basic.map((d) => d.order)).toEqual(Array.from({ length: 29 }, (_, i) => i + 1));
    expect(basic.filter((d) => d.condition.kind === 'pack')).toHaveLength(packIds.size);
  });

  it('ids are unique, well-formed and (set, order) is unique', () => {
    const ids = file.stickers.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(STICKER_ID_PATTERN.test(id), id).toBe(true);
    const slots = file.stickers.map((d) => `${d.set}:${String(d.order)}`);
    expect(new Set(slots).size).toBe(slots.length);
    for (const d of file.stickers) {
      expect(['basic', 'treasure']).toContain(d.set);
      expect(isPositiveInt(d.order), d.id).toBe(true);
    }
  });

  it('conditions have valid values; pack stickers point at real packs, one per pack', () => {
    const packStickers: string[] = [];
    for (const { id, condition: c } of file.stickers) {
      switch (c.kind) {
        case 'streak':
          expect(isPositiveInt(c.days), id).toBe(true);
          break;
        case 'stars':
          expect(isPositiveInt(c.total), id).toBe(true);
          break;
        case 'pack':
          expect(packIds.has(c.packId), id).toBe(true);
          packStickers.push(c.packId);
          break;
        default:
          expect(['firstRound', 'perfect', 'treasure']).toContain(c.kind);
      }
    }
    expect(new Set(packStickers).size).toBe(packStickers.length);
    // Every pack has its sticker (stickers-v2.md): no pack is missing and none has two.
    expect([...packIds].filter((id) => !packStickers.includes(id))).toEqual([]);
    expect(packStickers).toHaveLength(packIds.size);
  });

  it('every sticker has one emoji, a name and a hint and cheer for each grade band', () => {
    const segmenter = new Intl.Segmenter('ko', { granularity: 'grapheme' });
    for (const d of file.stickers) {
      expect([...segmenter.segment(d.emoji)], d.id).toHaveLength(1);
      expect(d.name.trim().length > 0, d.id).toBe(true);
      for (const { id: band } of GRADE_BANDS) {
        expect(d.hint[band].trim().length > 0, `${d.id} hint ${band}`).toBe(true);
        expect(d.cheer[band].trim().length > 0, `${d.id} cheer ${band}`).toBe(true);
      }
    }
  });

  it('keeps the map emoji with its variation selector (stickers-v1.md 결정 2)', () => {
    expect(file.stickers.find((d) => d.id === 'pack-places')?.emoji).toBe('\u{1F5FA}\u{FE0F}');
  });

  it('hints never use pressure words, locks or prices (명세 5-3)', () => {
    const banned = /잠김|잠겨|못 받|아직도|자물쇠|\d+원|가격|구매|부모님과 함께/;
    for (const d of file.stickers) {
      for (const { id: band } of GRADE_BANDS) expect(banned.test(d.hint[band]), `${d.id} ${band}`).toBe(false);
    }
  });
});

describe('awardStickers with the real catalog (packs-v2)', () => {
  it.each([
    ['g1-colors', 'pack-colors'],
    ['g2-home', 'pack-home'],
    ['g3-school', 'pack-school'],
    ['g5-jobs', 'pack-jobs'],
    ['g5-transport', 'pack-town'],
  ])('first finish of %s gives %s only (the rest of the book is already owned)', (packId, stickerId) => {
    const others = STICKER_CATALOG.filter((d) => d.set === 'basic' && d.id !== stickerId).map((d) => d.id);
    const p = state(others);
    const award = awardStickers(p, roundOf({ packId, stars: 0 }), STICKER_CATALOG, NOW);
    expect(award.earned).toEqual([stickerId]);
    expect(award.progress.stickers?.[stickerId]).toBe(DAY);
    expect(awardStickers(award.progress, roundOf({ packId, stars: 3 }), STICKER_CATALOG, NOW).earned).toEqual([]);
  });

  it('every pack of the catalog gives exactly its own sticker, and not when the round was not finished', () => {
    for (const packId of packIds) {
      const p = state(STICKER_CATALOG.filter((d) => d.set === 'basic' && d.condition.kind !== 'pack').map((d) => d.id));
      const done = awardStickers(p, roundOf({ packId }), STICKER_CATALOG, NOW).earned;
      expect(done, packId).toHaveLength(1);
      expect(awardStickers(p, roundOf({ packId, packComplete: false }), STICKER_CATALOG, NOW).earned, packId).toEqual([]);
    }
  });
});


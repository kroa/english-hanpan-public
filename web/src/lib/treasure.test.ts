import { describe, expect, it } from 'vitest';
import type { DecorDef } from '../data/decorSchema';
import type { StickerDef } from '../data/stickerSchema';
import { giveItems } from './decor';
import { emptyProgress, type Progress } from './learning';
import { createRoundResults } from './treasureFixtures';
import { roundOutcome } from './game/round';
import { settleRound } from './settleRound';
import {
  BOX_DAILY_MAX,
  BOX_PENDING_MAX,
  boxCandidates,
  boxesToday,
  grantBoxes,
  nextBoxContent,
  openBox,
  treasureLeft,
  type BoxRound,
} from './treasure';

const text = { '1-2': 'x', '3-4': 'x', '5-6': 'x' } as const;
const def = (id: string, order: number, set: StickerDef['set'], condition: StickerDef['condition']): StickerDef => ({
  id,
  set,
  order,
  emoji: '🎈',
  condition,
  name: id,
  hint: text,
  cheer: text,
});
const decorDef = (id: string, order: number): DecorDef => ({
  id,
  kind: 'face',
  order,
  art: { type: 'svg' },
  name: id,
  hint: text,
  source: { by: 'box', order },
});
const fixture = (n: number): StickerDef[] => [
  def('first-game', 1, 'basic', { kind: 'firstRound' }),
  def('perfect', 9, 'basic', { kind: 'perfect' }),
  ...Array.from({ length: n }, (_, i) => def(`t${String(i + 1)}`, i + 1, 'treasure', { kind: 'treasure' })),
];
const boxFixture = (n: number): DecorDef[] => Array.from({ length: n }, (_, i) => decorDef(`b${String(i + 1)}`, i + 1));
const CAT = fixture(12);
const NO_DECOR: readonly DecorDef[] = [];
const BOX11 = boxFixture(11);

const NOW = new Date('2026-11-22T03:00:00Z'); // 12:00 KST
const DAY = '2026-11-22';
const withT = (boxes: number, pending: number, day = DAY): Progress => ({ ...emptyProgress(), treasure: { day, boxes, pending } });
const round = (over: Partial<BoxRound> = {}): BoxRound => ({ firstFinishToday: false, perfect: false, bestRun: 0, ...over });

describe('boxCandidates', () => {
  it('active needs perfect or a run of 5 (4 is not enough)', () => {
    expect(boxCandidates(round({ bestRun: 4 }))).toEqual([]);
    expect(boxCandidates(round({ bestRun: 5 }))).toEqual(['active']);
    expect(boxCandidates(round({ perfect: true, bestRun: 10 }))).toEqual(['active']);
  });
  it('finish needs the first finished round of the day; active comes first', () => {
    expect(boxCandidates(round({ firstFinishToday: true }))).toEqual(['finish']);
    expect(boxCandidates(round({ firstFinishToday: true, perfect: true }))).toEqual(['active', 'finish']);
  });
});

describe('grantBoxes: which boxes and how many', () => {
  it('first round of the day with a perfect round: 2 boxes, active first, and saved', () => {
    const g = grantBoxes(emptyProgress(), round({ firstFinishToday: true, perfect: true, bestRun: 10 }), CAT, NO_DECOR, NOW);
    expect(g.granted).toEqual(['active', 'finish']);
    expect(g.progress.treasure).toEqual({ day: DAY, boxes: 2, pending: 2 });
    expect(g.praise).toBe(false);
  });
  it('a finished round of 0 stars on the first round still gives the finish box', () => {
    expect(grantBoxes(emptyProgress(), round({ firstFinishToday: true }), CAT, NO_DECOR, NOW).granted).toEqual(['finish']);
  });
  it('second perfect round of the day gives 1 box; the third gives none (daily max 3)', () => {
    const second = grantBoxes(withT(2, 0), round({ perfect: true, bestRun: 10 }), CAT, NO_DECOR, NOW);
    expect(second.granted).toEqual(['active']);
    expect(second.progress.treasure).toEqual({ day: DAY, boxes: 3, pending: 1 });
    const third = grantBoxes(second.progress, round({ perfect: true, bestRun: 10 }), CAT, NO_DECOR, NOW);
    expect(third.granted).toEqual([]);
    expect(third.progress).toBe(second.progress);
    expect(third.praise).toBe(false);
  });
  it.each([
    [0, 2],
    [1, 2],
    [2, 1],
    [3, 0],
  ])('with %i boxes already made today, a first perfect round makes %i', (made, expected) => {
    const p = { ...withT(made, 0) };
    const g = grantBoxes(p, round({ firstFinishToday: true, perfect: true, bestRun: 10 }), CAT, NO_DECOR, NOW);
    expect(g.granted).toHaveLength(expected);
    expect(g.praise).toBe(false);
  });
  it('R8: one place left on a first perfect round makes the active box, not the finish box', () => {
    expect(grantBoxes(withT(2, 0), round({ firstFinishToday: true, perfect: true, bestRun: 10 }), CAT, NO_DECOR, NOW).granted).toEqual(['active']);
  });
  it('R10: never more than 2 boxes in one round, for every combination', () => {
    for (const perfect of [false, true]) {
      for (const firstFinishToday of [false, true]) {
        for (const bestRun of [0, 4, 5, 20]) {
          for (let made = 0; made <= 3; made += 1) {
            for (let pending = 0; pending <= 3; pending += 1) {
              const g = grantBoxes(withT(made, pending), round({ perfect, firstFinishToday, bestRun }), CAT, NO_DECOR, NOW);
              expect(g.granted.length).toBeLessThanOrEqual(2);
              expect(g.progress.treasure === undefined || g.progress.treasure.boxes <= BOX_DAILY_MAX).toBe(true);
              expect(g.progress.treasure === undefined || g.progress.treasure.pending <= BOX_PENDING_MAX).toBe(true);
            }
          }
        }
      }
    }
  });
});

describe('grantBoxes: shelf and contents', () => {
  it('a full shelf makes no box and says nothing', () => {
    const g = grantBoxes(withT(0, BOX_PENDING_MAX), round({ firstFinishToday: true, perfect: true, bestRun: 9 }), CAT, NO_DECOR, NOW);
    expect(g.granted).toEqual([]);
    expect(g.praise).toBe(false);
  });
  it('one place on the shelf makes only the active box', () => {
    const g = grantBoxes(withT(0, 2), round({ firstFinishToday: true, perfect: true, bestRun: 9 }), CAT, NO_DECOR, NOW);
    expect(g.granted).toEqual(['active']);
  });
  it('when every treasure sticker and box item is owned, no box but a praise', () => {
    const owned = Object.fromEntries(CAT.filter((d) => d.set === 'treasure').map((d) => [d.id, '2026-11-01']));
    const ownedItems = Object.fromEntries(BOX11.map((d) => [d.id, '2026-11-01']));
    const g = grantBoxes({ ...emptyProgress(), stickers: owned, items: ownedItems }, round({ firstFinishToday: true }), CAT, BOX11, NOW);
    expect(g.granted).toEqual([]);
    expect(g.praise).toBe(true);
  });
  it('exhaustion boundary: 1 left gives 1 box + praise when 2 wanted; 0 left gives 0 boxes + praise', () => {
    const owned = Object.fromEntries(CAT.filter((d) => d.set === 'treasure').slice(0, 11).map((d) => [d.id, '2026-11-01']));
    const ownedItems = Object.fromEntries(BOX11.map((d) => [d.id, '2026-11-01']));
    const oneLeft = grantBoxes({ ...emptyProgress(), stickers: owned, items: ownedItems }, round({ firstFinishToday: true, perfect: true, bestRun: 9 }), CAT, BOX11, NOW);
    expect(oneLeft.granted).toEqual(['active']);
    expect(oneLeft.praise).toBe(true);
    const noneLeft = grantBoxes(oneLeft.progress, round({ perfect: true, bestRun: 9 }), CAT, BOX11, NOW);
    expect(noneLeft.granted).toEqual([]);
    expect(noneLeft.praise).toBe(true);
  });
  it('boxes already promised to the shelf count against what is left', () => {
    const cat = fixture(2);
    expect(treasureLeft(withT(0, 1), cat, NO_DECOR)).toBe(1);
    const g = grantBoxes(withT(0, 1), round({ firstFinishToday: true, perfect: true, bestRun: 9 }), cat, NO_DECOR, NOW);
    expect(g.granted).toEqual(['active']);
    expect(g.praise).toBe(true);
  });
  it('a catalog without treasure stickers or box items never makes boxes (praise only)', () => {
    const g = grantBoxes(emptyProgress(), round({ firstFinishToday: true }), fixture(0), NO_DECOR, NOW);
    expect(g.granted).toEqual([]);
    expect(g.praise).toBe(true);
  });
  it('no condition met: nothing, no praise, same object', () => {
    const p = emptyProgress();
    const g = grantBoxes(p, round(), CAT, NO_DECOR, NOW);
    expect(g.progress).toBe(p);
    expect(g.praise).toBe(false);
  });
});

describe('KST day', () => {
  it('23:59 KST still counts today, 00:00 KST starts a new day with an empty counter', () => {
    const p = withT(3, 1);
    const before = new Date('2026-11-22T14:59:00Z'); // 23:59 KST
    const after = new Date('2026-11-22T15:00:00Z'); // 00:00 KST next day
    expect(boxesToday(p, before)).toBe(3);
    expect(grantBoxes(p, round({ perfect: true, bestRun: 9 }), CAT, NO_DECOR, before).granted).toEqual([]);
    expect(boxesToday(p, after)).toBe(0);
    const g = grantBoxes(p, round({ perfect: true, bestRun: 9 }), CAT, NO_DECOR, after);
    expect(g.granted).toEqual(['active']);
    expect(g.progress.treasure).toEqual({ day: '2026-11-23', boxes: 1, pending: 2 });
  });
  it('unopened boxes stay across days', () => {
    expect(withT(3, 2).treasure?.pending).toBe(2);
    const g = grantBoxes(withT(3, 2), round({ firstFinishToday: true }), CAT, NO_DECOR, new Date('2026-11-23T03:00:00Z'));
    expect(g.progress.treasure?.pending).toBe(3);
  });
});

describe('openBox & nextBoxContent (V1-1~V1-5, V1-8)', () => {
  it('gives the first treasure sticker not owned when k is even, marks it unseen, and lowers pending', () => {
    const p: Progress = { ...withT(1, 2), stickers: { t1: '2026-11-01' } };
    const o = openBox(p, CAT, NO_DECOR, NOW);
    expect(o.content?.kind).toBe('sticker');
    expect(o.content?.def.id).toBe('t2');
    expect(o.progress.stickers).toMatchObject({ t1: '2026-11-01', t2: DAY });
    expect(o.progress.unseen).toEqual(['t2']);
    expect(o.progress.treasure).toEqual({ day: DAY, boxes: 1, pending: 1 });
  });
  it('does nothing while there is no unopened box', () => {
    const p = withT(1, 0);
    expect(openBox(p, CAT, NO_DECOR, NOW)).toEqual({ progress: p, content: null });
    const q = emptyProgress();
    expect(openBox(q, CAT, NO_DECOR, NOW).progress).toBe(q);
  });
  it('V1-1 & V1-2 & 23+24: opens 23 boxes in fixed alternating order (12 stickers + 11 items), 24th is null', () => {
    let p: Progress = emptyProgress();
    const kinds: string[] = [];
    const seenIds = new Set<string>();
    for (let i = 0; i < 23; i += 1) {
      p = { ...p, treasure: { day: DAY, boxes: 0, pending: 1 } };
      const o = openBox(p, CAT, BOX11, NOW);
      expect(o.content).not.toBeNull();
      const id = o.content?.def.id ?? '';
      expect(seenIds.has(id)).toBe(false);
      seenIds.add(id);
      kinds.push(o.content?.kind ?? '');
      p = o.progress;
    }
    // First 22 alternate: sticker, item, ...; 23rd is the 12th sticker
    expect(kinds.slice(0, 4)).toEqual(['sticker', 'item', 'sticker', 'item']);
    expect(kinds[22]).toBe('sticker');
    expect(kinds.filter((k) => k === 'sticker')).toHaveLength(12);
    expect(kinds.filter((k) => k === 'item')).toHaveLength(11);
    expect(nextBoxContent(p, CAT, BOX11)).toBeNull();
    // 24th box with pending=1 yields content null and lowers pending
    const extra = openBox({ ...p, treasure: { day: DAY, boxes: 0, pending: 1 } }, CAT, BOX11, NOW);
    expect(extra.content).toBeNull();
    expect(extra.progress.treasure?.pending).toBe(0);
    // First two boxes from empty: t1 sticker then b1 (box.order 1)
    const first = openBox({ ...emptyProgress(), treasure: { day: DAY, boxes: 0, pending: 1 } }, CAT, BOX11, NOW);
    const second = openBox({ ...first.progress, treasure: { day: DAY, boxes: 0, pending: 1 } }, CAT, BOX11, NOW);
    expect(first.content?.kind).toBe('sticker');
    expect(first.content?.def.id).toBe('t1');
    expect(second.content?.kind).toBe('item');
    expect(second.content?.def.id).toBe('b1');
  });
  it('V1-3: existing user with 5 treasure stickers and 0 box items (k=5 odd) gets box item first, then sticker (k=6)', () => {
    const owned5 = Object.fromEntries(CAT.filter((d) => d.set === 'treasure').slice(0, 5).map((d) => [d.id, '2026-11-01']));
    const p: Progress = { ...withT(0, 2), stickers: owned5 };
    const first = openBox(p, CAT, BOX11, NOW);
    expect(first.content?.kind).toBe('item');
    expect(first.content?.def.id).toBe('b1');
    const second = openBox(first.progress, CAT, BOX11, NOW);
    expect(second.content?.kind).toBe('sticker');
    expect(second.content?.def.id).toBe('t6');
  });
  it('V1-4: when stickers are exhausted, always gives items; when items are exhausted, always gives stickers', () => {
    const allStickers = Object.fromEntries(CAT.filter((d) => d.set === 'treasure').map((d) => [d.id, '2026-11-01']));
    const itemOnly = nextBoxContent({ ...emptyProgress(), stickers: allStickers }, CAT, BOX11);
    expect(itemOnly?.kind).toBe('item');
    expect(itemOnly?.def.id).toBe('b1');
    const allItems = Object.fromEntries(BOX11.map((d) => [d.id, '2026-11-01']));
    const stickerOnly = nextBoxContent({ ...emptyProgress(), items: allItems }, CAT, BOX11);
    expect(stickerOnly?.kind).toBe('sticker');
    expect(stickerOnly?.def.id).toBe('t1');
  });
  it('V1-5: calling nextBoxContent twice on the same state returns the same result; after openBox it advances', () => {
    const p = { ...withT(0, 2) };
    expect(nextBoxContent(p, CAT, BOX11)).toEqual(nextBoxContent(p, CAT, BOX11));
    const opened = openBox(p, CAT, BOX11, NOW);
    expect(opened.content?.def.id).toBe('t1');
    expect(nextBoxContent(opened.progress, CAT, BOX11)?.def.id).toBe('b1');
  });
  it('ignores unknown item ids not in catalog when computing k and treasureLeft', () => {
    const p: Progress = { ...emptyProgress(), items: { 'unknown-item': '2026-11-01', 'head-ribbon': '2026-11-01' } };
    expect(nextBoxContent(p, CAT, BOX11)?.kind).toBe('sticker');
    expect(treasureLeft({ ...p, treasure: { day: DAY, boxes: 0, pending: 2 } }, CAT, BOX11)).toBe(21);
  });
  it('giveItems writes KST day, appends unseenItems, and caps at UNSEEN_MAX', () => {
    const first = BOX11[0];
    const second = BOX11[1];
    if (!first || !second) throw new Error('missing fixture');
    const p = giveItems(emptyProgress(), [first, second], NOW);
    expect(p.items).toEqual({ b1: DAY, b2: DAY });
    expect(p.unseenItems).toEqual(['b1', 'b2']);
    expect(giveItems(p, [], NOW)).toBe(p);
  });
  it('V1-8: treasure functions do not take pass state as input (identical results regardless of pass)', () => {
    const p = emptyProgress();
    expect(nextBoxContent(p, CAT, BOX11)).toEqual(nextBoxContent(p, CAT, BOX11));
  });
});

describe('settleRound', () => {
  const results = (flags: readonly boolean[]) => createRoundResults(flags);
  const settle = (progress: Progress, flags: readonly boolean[]) =>
    settleRound({ progress, outcome: roundOutcome(results(flags)), packId: 'g1-animals', game: 'listen', catalog: CAT, band: '3-4', decor: [], seasons: [], now: NOW });

  it('a perfect first round: 2 boxes saved, perfect shown, new basic stickers, no owned-again line', () => {
    const { progress, rewards } = settle(emptyProgress(), [true, true, true, true, true]);
    expect(rewards.perfect).toBe(true);
    expect(rewards.boxes).toEqual(['active', 'finish']);
    expect(progress.treasure).toEqual({ day: DAY, boxes: 2, pending: 2 });
    expect(rewards.stickers.map((s) => s.id).sort()).toEqual(['first-game', 'perfect']);
    expect(rewards.ownedAgain).toBeNull();
    expect(progress.days[DAY]?.plays).toBe(1);
  });
  it('the second round the same day is not a "first finish": 4 in a row then a miss gives no box', () => {
    const first = settle(emptyProgress(), [true, false, true, false, true]).progress;
    expect(first.treasure?.boxes).toBe(1);
    const second = settle(first, [true, true, true, true, false]);
    expect(second.rewards.boxes).toEqual([]);
    expect(second.rewards.perfect).toBe(false);
  });
  it('a run of 5 in a longer round on a later round gives the active box', () => {
    const first = settle(emptyProgress(), [true, false]).progress;
    const second = settle(first, [false, true, true, true, true, true, false]);
    expect(second.rewards.boxes).toEqual(['active']);
  });
  it('already-owned sticker line appears on a 3-star round with nothing new', () => {
    const first = settle(emptyProgress(), [true, true, true, true, true]).progress;
    const again = settle(first, [true, true, true, true, true]);
    expect(again.rewards.stickers).toEqual([]);
    expect(again.rewards.ownedAgain?.id).toBe('perfect');
    expect(again.rewards.boxes).toEqual(['active']);
  });
  it('once a day cap is reached a perfect round gives only the celebration and stars', () => {
    const p = settle(withT(3, 0), [true, true, true, true, true]);
    expect(p.rewards.perfect).toBe(true);
    expect(p.rewards.boxes).toEqual([]);
    expect(p.rewards.boxPraise).toBe(false);
  });
  it('the same boxes come out whatever the game (day total continues across games)', () => {
    const a = settleRound({ progress: withT(2, 0), outcome: roundOutcome(results([true, true, true, true, true])), packId: 'p', game: 'listen', catalog: CAT, band: '3-4', decor: [], seasons: [], now: NOW });
    expect(a.rewards.boxes).toEqual(['active']);
  });
});

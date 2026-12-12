import { describe, expect, it } from 'vitest';
import type { StickerDef } from '../data/stickerSchema';
import { applyAttendance } from './attendance';
import { applyRound, emptyProgress, type Progress } from './learning';
import {
  UNSEEN_MAX,
  awardStickers,
  emptyGradeSlots,
  hasUnseen,
  isPackComplete,
  markSeen,
  ownedCount,
  ownedAgainSticker,
  ownedStickers,
  stickerTilt,
  unseenStickerIds,
  visibleStickers,
  type StickerRound,
} from './stickers';

const text = { '1-2': 'x', '3-4': 'x', '5-6': 'x' } as const;
const def = (id: string, order: number, condition: StickerDef['condition'], set: StickerDef['set'] = 'basic'): StickerDef => ({
  id,
  set,
  order,
  emoji: '🌱',
  condition,
  name: id,
  hint: text,
  cheer: text,
});

/** Small fixed catalog in the real order (시작 → 출석 → 별 → 만점 → 단어팩), listed shuffled on purpose. */
const CATALOG: readonly StickerDef[] = [
  def('pack-a', 12, { kind: 'pack', packId: 'g1-animals' }),
  def('first-game', 1, { kind: 'firstRound' }),
  def('streak-3', 2, { kind: 'streak', days: 3 }),
  def('streak-7', 3, { kind: 'streak', days: 7 }),
  def('streak-14', 4, { kind: 'streak', days: 14 }),
  def('streak-30', 5, { kind: 'streak', days: 30 }),
  def('stars-10', 6, { kind: 'stars', total: 10 }),
  def('stars-30', 7, { kind: 'stars', total: 30 }),
  def('stars-100', 8, { kind: 'stars', total: 100 }),
  def('perfect', 9, { kind: 'perfect' }),
  def('pack-f', 13, { kind: 'pack', packId: 'g2-food' }),
  def('tr-acorn', 1, { kind: 'treasure' }, 'treasure'),
];

const NOW = new Date('2026-11-22T03:00:00Z'); // 12:00 KST
const DAY = '2026-11-22';
const round = (over: Partial<StickerRound> = {}): StickerRound => ({ packId: 'g2-food', stars: 1, packComplete: true, ...over });

/** Progress after a finished round (stars total, attendance), owning everything but the ids in `missing`. */
function state(stars: number, best: number, owned: readonly string[] = []): Progress {
  return {
    ...emptyProgress(),
    stars,
    attendance: { lastDay: DAY, streak: best, best },
    stickers: Object.fromEntries(owned.map((id) => [id, '2026-11-01'])),
  };
}
const ALL_BUT = (...ids: string[]) => CATALOG.filter((d) => d.set === 'basic' && !ids.includes(d.id)).map((d) => d.id);
const earned = (p: Progress, r: StickerRound = round()) => awardStickers(p, r, CATALOG, NOW).earned;

describe('awardStickers: thresholds', () => {
  it.each([
    [9, 'stars-10', false],
    [10, 'stars-10', true],
    [29, 'stars-30', false],
    [30, 'stars-30', true],
    [99, 'stars-100', false],
    [100, 'stars-100', true],
  ] as const)('total stars %i: %s given = %s', (stars, id, given) => {
    expect(earned(state(stars, 1, ALL_BUT(id)))).toEqual(given ? [id] : []);
  });

  it.each([
    [2, 'streak-3', false],
    [3, 'streak-3', true],
    [6, 'streak-7', false],
    [7, 'streak-7', true],
    [13, 'streak-14', false],
    [14, 'streak-14', true],
    [29, 'streak-30', false],
    [30, 'streak-30', true],
  ] as const)('streak best %i: %s given = %s', (best, id, given) => {
    expect(earned(state(0, best, ALL_BUT(id)))).toEqual(given ? [id] : []);
  });

  it('real attendance: day 2 gives no streak sticker, day 3 does', () => {
    const owned = ALL_BUT('streak-3');
    const day2 = { ...state(0, 0, owned), attendance: applyAttendance({ lastDay: '2026-11-21', streak: 1, best: 1 }, NOW) };
    expect(day2.attendance.best).toBe(2);
    expect(earned(day2)).toEqual([]);
    const day3 = { ...state(0, 0, owned), attendance: applyAttendance({ lastDay: '2026-11-21', streak: 2, best: 2 }, NOW) };
    expect(earned(day3)).toEqual(['streak-3']);
  });

  it('streak uses the best on record, so a broken streak keeps what was reached', () => {
    const p: Progress = { ...state(0, 0, ALL_BUT('streak-3')), attendance: { lastDay: DAY, streak: 1, best: 3 } };
    expect(earned(p)).toEqual(['streak-3']);
  });

  it('perfect only for a 3-star round', () => {
    const p = state(0, 1, ALL_BUT('perfect'));
    expect(earned(p, round({ stars: 2 }))).toEqual([]);
    expect(earned(p, round({ stars: 3 }))).toEqual(['perfect']);
  });
});

describe('awardStickers: first round and packs', () => {
  it('the first finished round (real applyRound + applyAttendance) gives the start sticker and its pack sticker', () => {
    const rounded = applyRound(emptyProgress(), { packId: 'g1-animals', game: 'listen', stars: 1, correct: 2, total: 5, words: [] }, NOW);
    const p = { ...rounded, attendance: applyAttendance(rounded.attendance, NOW) };
    const award = awardStickers(p, round({ packId: 'g1-animals' }), CATALOG, NOW);
    expect(award.earned).toEqual(['first-game', 'pack-a']);
    expect(award.progress.stickers).toEqual({ 'first-game': DAY, 'pack-a': DAY });
    expect(award.progress.unseen).toEqual(['first-game', 'pack-a']);
  });

  it('pack sticker: first finish of that pack only, whatever the stars; a second finish gives nothing', () => {
    const p = state(0, 1, ALL_BUT('pack-f', 'pack-a'));
    const first = awardStickers(p, round({ packId: 'g2-food', stars: 0 }), CATALOG, NOW);
    expect(first.earned).toEqual(['pack-f']);
    expect(awardStickers(first.progress, round({ packId: 'g2-food', stars: 3 }), CATALOG, NOW).earned).toEqual([]);
  });

  it('a round not played to the end gives no pack sticker', () => {
    expect(earned(state(0, 1, ALL_BUT('pack-f')), round({ packComplete: false }))).toEqual([]);
  });

  it('several conditions in one round: all of them, in catalog order', () => {
    const p: Progress = { ...emptyProgress(), stars: 10, attendance: { lastDay: DAY, streak: 3, best: 3 } };
    expect(earned(p, round({ packId: 'g1-animals', stars: 3 }))).toEqual(['first-game', 'streak-3', 'stars-10', 'perfect', 'pack-a']);
  });

  it('never gives treasure stickers by condition', () => {
    const p: Progress = { ...emptyProgress(), stars: 500, attendance: { lastDay: DAY, streak: 40, best: 40 } };
    expect(earned(p, round({ stars: 3 }))).not.toContain('tr-acorn');
  });
});

describe('awardStickers: no duplicates, recovery, unknown ids', () => {
  it('an owned sticker is never given again and keeps its first day', () => {
    const p = state(50, 10, ['first-game', 'streak-3', 'stars-10']);
    const award = awardStickers(p, round({ stars: 3 }), CATALOG, NOW);
    expect(award.earned).not.toContain('stars-10');
    expect(award.progress.stickers?.['stars-10']).toBe('2026-11-01');
  });

  it('nothing new: the same progress object comes back', () => {
    const p = state(0, 1, ALL_BUT());
    const award = awardStickers(p, round({ stars: 3 }), CATALOG, NOW);
    expect(award.earned).toEqual([]);
    expect(award.progress).toBe(p);
  });

  it('stickers wiped by an older app tab come back from the current state on the next round', () => {
    const p: Progress = { ...emptyProgress(), stars: 35, attendance: { lastDay: DAY, streak: 8, best: 8 } }; // no stickers field
    expect(earned(p)).toEqual(['first-game', 'streak-3', 'streak-7', 'stars-10', 'stars-30', 'pack-f']);
  });

  it('keeps unknown ids in storage but ignores them for awarding, counting and dots', () => {
    const p: Progress = { ...state(0, 1, ['first-game', 'old-thing']), unseen: ['old-thing'] };
    const award = awardStickers(p, round({ packComplete: false }), CATALOG, NOW);
    expect(award.earned).toEqual([]);
    expect(award.progress.stickers).toHaveProperty('old-thing');
    expect(ownedCount(p, CATALOG, 'basic')).toBe(1);
    expect(hasUnseen(p, CATALOG)).toBe(false);
  });

  it('a stored id named like an Object property is not mistaken for an owned sticker', () => {
    const toString = def('constructor', 1, { kind: 'firstRound' });
    const award = awardStickers(state(0, 1), round(), [toString], NOW);
    expect(award.earned).toEqual(['constructor']);
  });

  it(`unseen keeps at most ${UNSEEN_MAX} ids, newest last, no duplicates`, () => {
    const old = Array.from({ length: UNSEEN_MAX }, (_, i) => `x-${i}`);
    const p: Progress = { ...state(0, 1, ALL_BUT('first-game')), unseen: ['first-game', ...old.slice(1)] };
    const award = awardStickers({ ...p, stickers: {} }, round({ packComplete: false }), [CATALOG[1] as StickerDef], NOW);
    expect(award.progress.unseen).toHaveLength(UNSEEN_MAX);
    expect(award.progress.unseen?.at(-1)).toBe('first-game');
    expect(new Set(award.progress.unseen).size).toBe(UNSEEN_MAX);
  });
});

describe('ownedAgainSticker (treasure-bonus.md 15-4)', () => {
  const all = ['first-game', 'streak-3', 'stars-10', 'perfect', 'pack-a', 'pack-f'];
  it('gives the owned "perfect" sticker when this round made 3 stars and nothing new came', () => {
    expect(ownedAgainSticker(state(50, 3, all), round({ stars: 3 }), CATALOG, [])?.id).toBe('perfect');
  });
  it('gives the owned pack sticker for the finished pack, not another pack', () => {
    expect(ownedAgainSticker(state(50, 3, all), round({ stars: 1, packId: 'g2-food' }), CATALOG, [])?.id).toBe('pack-f');
    expect(ownedAgainSticker(state(50, 3, all), round({ stars: 1, packId: 'g1-animals' }), CATALOG, [])?.id).toBe('pack-a');
  });
  it('takes the first in catalog order when several apply', () => {
    expect(ownedAgainSticker(state(50, 3, all), round({ stars: 3, packId: 'g1-animals' }), CATALOG, [])?.id).toBe('perfect');
  });
  it('is null when a new sticker was earned in the same round', () => {
    expect(ownedAgainSticker(state(50, 3, all), round({ stars: 3 }), CATALOG, ['stars-30'])).toBeNull();
  });
  it('ignores cumulative conditions (stars, streak, first round)', () => {
    const own = ['first-game', 'streak-3', 'stars-10', 'stars-30'];
    expect(ownedAgainSticker(state(50, 3, own), round({ stars: 1, packId: 'g9-none', packComplete: false }), CATALOG, [])).toBeNull();
  });
  it('is null when the round condition holds but the sticker is not owned, or the pack was not finished', () => {
    expect(ownedAgainSticker(state(50, 3, []), round({ stars: 3 }), CATALOG, [])).toBeNull();
    expect(ownedAgainSticker(state(50, 3, all), round({ stars: 1, packComplete: false }), CATALOG, [])).toBeNull();
  });
  it('never offers treasure stickers', () => {
    expect(ownedAgainSticker(state(50, 3, ['tr-acorn']), round({ stars: 1, packComplete: false }), CATALOG, [])).toBeNull();
  });
});

describe('isPackComplete (정책 결정: 결과 화면 도달)', () => {
  it('true when every question has an answer, false for a partial or empty round', () => {
    expect(isPackComplete({ total: 5, results: [1, 2, 3, 4, 5] })).toBe(true);
    expect(isPackComplete({ total: 5, results: [1, 2, 3, 4] })).toBe(false);
    expect(isPackComplete({ total: 0, results: [] })).toBe(false);
  });
});

describe('sticker book view', () => {
  it('lists a set in catalog order with earned days, null for empty slots and bad days', () => {
    const p: Progress = { ...emptyProgress(), stickers: { 'streak-3': '2026-11-20', perfect: 'nope' } };
    const list = ownedStickers(p, CATALOG, 'basic');
    expect(list.map((s) => s.def.id)).toEqual(['first-game', 'streak-3', 'streak-7', 'streak-14', 'streak-30', 'stars-10', 'stars-30', 'stars-100', 'perfect', 'pack-a', 'pack-f']);
    expect(list.find((s) => s.def.id === 'streak-3')?.day).toBe('2026-11-20');
    expect(list.find((s) => s.def.id === 'perfect')?.day).toBeNull();
    expect(ownedCount(p, CATALOG, 'basic')).toBe(1);
  });

  it('unseen dots: only owned catalog ids; markSeen removes one or all', () => {
    const p: Progress = { ...state(0, 1, ['first-game', 'streak-3']), unseen: ['first-game', 'streak-3', 'stars-10'] };
    expect(unseenStickerIds(p, CATALOG)).toEqual(['first-game', 'streak-3']);
    const one = markSeen(p, ['first-game']);
    expect(one.unseen).toEqual(['streak-3', 'stars-10']);
    expect(hasUnseen(one, CATALOG)).toBe(true);
    expect(hasUnseen(markSeen(one, ['streak-3']), CATALOG)).toBe(false);
    expect(markSeen(p).unseen).toEqual([]);
    expect(markSeen(one, ['perfect'])).toBe(one);
    expect(markSeen(emptyProgress())).toEqual(emptyProgress());
  });

  it('tilt is fixed per id and stays within the limit', () => {
    for (const d of CATALOG) {
      const t = stickerTilt(d.id, 6);
      expect(Math.abs(t)).toBeLessThanOrEqual(6);
      expect(stickerTilt(d.id, 6)).toBe(t);
      expect(Math.abs(stickerTilt(d.id, 2))).toBeLessThanOrEqual(2);
    }
    expect(new Set(CATALOG.map((d) => stickerTilt(d.id, 6))).size).toBeGreaterThan(3);
  });
});

describe('sticker book by grade (grade-screens.md 5절)', () => {
  const ids = (list: readonly { def: { id: string } }[]) => list.map((s) => s.def.id);
  const none: Progress = emptyProgress();

  it('empty slots show only this grade pack stickers; common stickers always stay', () => {
    const all = ownedStickers(none, CATALOG, 'basic');
    expect(ids(visibleStickers(all, 2))).toEqual(ids(all).filter((id) => id !== 'pack-a'));
    expect(ids(visibleStickers(all, 1))).toEqual(ids(all).filter((id) => id !== 'pack-f'));
    expect(ids(visibleStickers(all, 4))).toEqual(ids(all).filter((id) => id !== 'pack-a' && id !== 'pack-f'));
  });

  it('a sticker already earned stays in the book after the grade moves on', () => {
    const p: Progress = { ...none, stickers: { 'pack-a': '2026-11-20' } };
    const all = ownedStickers(p, CATALOG, 'basic');
    expect(ids(visibleStickers(all, 5))).toContain('pack-a');
    expect(ids(visibleStickers(all, 5))).not.toContain('pack-f');
    expect(visibleStickers(all, 5).find((s) => s.def.id === 'pack-a')?.day).toBe('2026-11-20');
  });

  it('counts the empty slots of the own grade only', () => {
    const all = ownedStickers(none, CATALOG, 'basic');
    expect(emptyGradeSlots(all, 2)).toBe(1);
    expect(emptyGradeSlots(all, 3)).toBe(0);
    const owned = ownedStickers({ ...none, stickers: { 'pack-f': '2026-11-20' } }, CATALOG, 'basic');
    expect(emptyGradeSlots(owned, 2)).toBe(0);
  });
});

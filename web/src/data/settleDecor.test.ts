/** settleRound's last step (ADR 0014 3절): decor items unlocked by this round's stars or sticker sets, with the real catalogs. */
import { describe, expect, it } from 'vitest';
import type { GradeBand } from '../lib/grade';
import { roundOutcome } from '../lib/game/round';
import { emptyProgress, type Progress } from '../lib/learning';
import { settleRound } from '../lib/settleRound';
import { createRoundResults } from '../lib/treasureFixtures';
import { DECOR_CATALOG } from './decorSource';
import { SEASONS } from './seasonSource';
import { STICKER_CATALOG } from './stickerSource';

const NOW = new Date('2026-12-01T03:00:00Z');
const settle = (progress: Progress, flags: readonly boolean[], band: GradeBand = '3-4', packId = 'g2-food') =>
  settleRound({ progress, outcome: roundOutcome(createRoundResults(flags)), packId, game: 'listen', catalog: STICKER_CATALOG, band, decor: DECOR_CATALOG, seasons: SEASONS, now: NOW });
const stars = (n: number): Progress => ({ ...emptyProgress(), stars: n });
const ids = (list: readonly { id: string }[]) => list.map((d) => d.id);

describe('settleRound: decor items', () => {
  it('a plain round far from a step gives no items and no decor fields', () => {
    const { progress, rewards } = settle(stars(0), [true, false, false, false, false]);
    expect(rewards.items).toEqual([]);
    expect(progress.items).toBeUndefined();
  });

  it('crossing the first step (5 stars) with this round gives the ribbon, saved with a "new" mark', () => {
    // 3 correct of 5 = 2 stars or so; start at 3 so the total reaches 5 after the round
    const before = stars(3);
    const { progress, rewards } = settle(before, [true, true, true, true, true]);
    expect(progress.stars).toBeGreaterThanOrEqual(5);
    expect(ids(rewards.items)).toContain('head-ribbon');
    expect(progress.items?.['head-ribbon']).toBe('2026-12-01');
    expect(progress.unseenItems).toContain('head-ribbon');
  });

  it('the exact step: 5 stars gives it, 4 does not', () => {
    // one more star than the round gives is easiest to set up by looking at what the round adds
    const probe = settle(stars(0), [true, true, true, true, true]).progress.stars;
    expect(probe).toBeGreaterThan(0);
    expect(ids(settle(stars(5 - probe), [true, true, true, true, true]).rewards.items)).toEqual(['head-ribbon']);
    expect(ids(settle(stars(4 - probe), [true, true, true, true, true]).rewards.items)).toEqual([]);
  });

  it('a grade-5/6 child needs the higher total for the bed (35, not 30)', () => {
    const probe = settle(stars(0), [true, true, true, true, true], '5-6').progress.stars;
    expect(ids(settle(stars(30 - probe), [true, true, true, true, true], '5-6').rewards.items)).not.toContain('furn-bed');
    expect(ids(settle(stars(35 - probe), [true, true, true, true, true], '5-6').rewards.items)).toContain('furn-bed');
  });

  it('a sticker set finished by this very round unlocks its item in the same settle (stickers are judged first)', () => {
    // 11 of the 12 pack stickers already owned; this round finishes pack-food (g2-food) -> pack set of 12 completes
    const packs = ['animals', 'places', 'colors', 'body', 'home', 'weather', 'actions', 'school', 'jobs', 'nature', 'town'].map((p) => `pack-${p}`);
    const before: Progress = { ...stars(0), stickers: Object.fromEntries(packs.map((id) => [id, '2026-11-01'])), items: { 'head-explorer': '2026-11-02' } };
    const { rewards } = settle(before, [true, true, true, true, true]);
    expect(ids(rewards.stickers)).toContain('pack-food');
    expect(ids(rewards.items)).toContain('furn-sofa');
    expect(ids(rewards.items)).not.toContain('head-explorer'); // already owned
  });

  it('settling the same state again gives nothing new for items already owned', () => {
    const first = settle(stars(3), [true, true, true, true, true]);
    const again = settle(first.progress, [true, true, true, true, true]);
    expect(ids(again.rewards.items)).not.toContain('head-ribbon');
    expect(again.progress.items?.['head-ribbon']).toBe('2026-12-01');
  });
});

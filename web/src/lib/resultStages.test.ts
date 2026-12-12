import { describe, expect, it } from 'vitest';
import type { StickerDef } from '../data/stickerSchema';
import { AUTO_STAGES_MAX_MS, BOX_OPEN_MS, PERFECT_MS, PERFECT_REDUCED_MS } from './reward';
import { resultStages, stagesTotalMs, stickerOpenDelayMs } from './resultStages';

const def = (id: string): StickerDef => ({
  id,
  set: 'basic',
  order: 1,
  emoji: '⭐',
  condition: { kind: 'perfect' },
  name: id,
  hint: { '1-2': '', '3-4': '', '5-6': '' },
  cheer: { '1-2': '', '3-4': '', '5-6': '' },
});
const stickers = (n: number) => Array.from({ length: n }, (_, i) => def(`s${String(i)}`));

describe('resultStages', () => {
  it('has no stages for a plain round', () => {
    expect(resultStages({ perfect: false, stickers: [], ownedAgain: null })).toEqual([]);
  });
  it('puts the celebration first and keeps it at 1.6s (1.2s with reduced motion)', () => {
    const stages = resultStages({ perfect: true, stickers: [], ownedAgain: null });
    expect(stages[0]).toEqual({ kind: 'perfect', ms: PERFECT_MS });
    expect(PERFECT_MS).toBe(1600);
    expect(resultStages({ perfect: true, stickers: [], ownedAgain: null }, true)[0]?.ms).toBe(PERFECT_REDUCED_MS);
  });
  it('the owned line has no running time and is skipped when new stickers come', () => {
    expect(resultStages({ perfect: false, stickers: [], ownedAgain: def('x') }).map((s) => s.kind)).toEqual(['owned']);
    expect(resultStages({ perfect: false, stickers: stickers(1), ownedAgain: null }).map((s) => s.kind)).toEqual(['stars', 'sticker']);
  });
  it('the new-item card is a tap stage after the sticker show and adds no running time, even with 3 stickers and a perfect round', () => {
    const items = [{ id: 'head-ribbon' }] as never;
    const without = resultStages({ perfect: true, stickers: stickers(3), ownedAgain: null });
    const withItems = resultStages({ perfect: true, stickers: stickers(3), ownedAgain: null, items });
    expect(withItems.map((s) => s.kind)).toEqual([...without.map((s) => s.kind), 'items']);
    expect(withItems.at(-1)?.ms).toBe(0);
    expect(stagesTotalMs(withItems)).toBe(stagesTotalMs(without));
    expect(stagesTotalMs(withItems)).toBeLessThanOrEqual(AUTO_STAGES_MAX_MS);
    expect(resultStages({ perfect: false, stickers: [], ownedAgain: null, items }).map((s) => s.kind)).toEqual(['items']);
    expect(resultStages({ perfect: false, stickers: [], ownedAgain: null, items: [] })).toEqual([]);
  });
  it('self-running time stays within 4s for perfect + up to 3 new stickers, box opening excluded', () => {
    for (let n = 0; n <= 3; n += 1) {
      for (const perfect of [false, true]) {
        const total = stagesTotalMs(resultStages({ perfect, stickers: stickers(n), ownedAgain: null }));
        expect(total).toBeLessThanOrEqual(AUTO_STAGES_MAX_MS);
      }
    }
  });
  it('a day\'s first round waits for the attendance chip before the sticker show, as before the celebration existed', () => {
    expect(stickerOpenDelayMs(true, true)).toBe(stickerOpenDelayMs(false));
    expect(stickerOpenDelayMs(false, true)).toBe(stickerOpenDelayMs(false));
  });
  it('a box opens in 1.3s and the sticker overlay opens sooner after a celebration', () => {
    expect(BOX_OPEN_MS).toBe(1300);
    expect(stickerOpenDelayMs(true)).toBeLessThan(stickerOpenDelayMs(false));
  });
});

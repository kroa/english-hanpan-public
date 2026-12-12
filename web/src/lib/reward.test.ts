import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CONFETTI_MAX, REWARD_AUTO_CLOSE_MS, STICKER_REWARD_MAX_MS, makeConfetti, stickerRewardDoneMs } from './reward';

function seeded(seed = 1) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

describe('reward timing', () => {
  it('auto-closes within the 1-2 second window', () => {
    expect(REWARD_AUTO_CLOSE_MS).toBeGreaterThanOrEqual(1000);
    expect(REWARD_AUTO_CLOSE_MS).toBeLessThan(2000);
  });

  it('matches --dur-reward in tokens.css', () => {
    const css = readFileSync(new URL('../styles/tokens.css', import.meta.url), 'utf8');
    const match = /--dur-reward:\s*(\d+)ms/.exec(css);
    expect(Number(match?.[1])).toBe(REWARD_AUTO_CLOSE_MS);
  });
});

describe('makeConfetti', () => {
  it('never exceeds the 12 piece cap', () => {
    expect(CONFETTI_MAX).toBe(12);
    expect(makeConfetti(12, seeded())).toHaveLength(12);
    expect(makeConfetti(13, seeded())).toHaveLength(12);
    expect(makeConfetti(1000, seeded())).toHaveLength(12);
  });

  it('handles empty and invalid counts', () => {
    expect(makeConfetti(0)).toEqual([]);
    expect(makeConfetti(-1)).toEqual([]);
    expect(makeConfetti(Number.NaN)).toEqual([]);
    expect(makeConfetti(Number.POSITIVE_INFINITY)).toEqual([]);
    expect(makeConfetti(5.9, seeded())).toHaveLength(5);
  });

  it('keeps every piece within the burst radius and short delay', () => {
    for (const p of makeConfetti(12, seeded(42), 140)) {
      expect(Math.hypot(p.dx, p.dy)).toBeLessThanOrEqual(141);
      expect(Math.hypot(p.dx, p.dy)).toBeGreaterThanOrEqual(140 * 0.7 - 1);
      expect(p.delay).toBeGreaterThanOrEqual(0);
      expect(p.delay).toBeLessThanOrEqual(0.08);
      expect(['blush', 'sky', 'butter', 'peach']).toContain(p.color);
    }
  });

  it('sticker burst: 24 pieces in three colors only when asked (sticker-screens.md 2-2)', () => {
    const pieces = makeConfetti(24, seeded(3), 140, ['blush', 'sky', 'butter'], 24);
    expect(pieces).toHaveLength(24);
    expect(new Set(pieces.map((p) => p.color))).toEqual(new Set(['blush', 'sky', 'butter']));
    expect(makeConfetti(30, seeded(3), 140, ['butter'], 24)).toHaveLength(24);
    expect(makeConfetti(3, seeded(3), 140, []).map((p) => p.color)).toEqual(['blush', 'sky', 'butter']);
  });

  it('is deterministic for a given random source', () => {
    expect(makeConfetti(8, seeded(7))).toEqual(makeConfetti(8, seeded(7)));
  });
});

describe('stickerRewardDoneMs (sticker-screens.md 2-2·2-3)', () => {
  it('one sticker 1400ms, three about 1640ms, never over 2000ms', () => {
    expect(stickerRewardDoneMs(1)).toBe(1400);
    expect(stickerRewardDoneMs(3)).toBe(1640);
    expect(stickerRewardDoneMs(6)).toBe(2000);
    expect(stickerRewardDoneMs(12)).toBe(2000);
    expect(stickerRewardDoneMs(0)).toBe(1400);
    for (let n = 1; n <= 20; n += 1) expect(stickerRewardDoneMs(n)).toBeLessThanOrEqual(STICKER_REWARD_MAX_MS);
  });
});

import { describe, expect, it } from 'vitest';
import {
  POP_KEYFRAMES,
  POP_TIMING,
  RISE_IN,
  SCREEN_TRANSITION,
  SETUP_SHAKE_X,
  SHAKE_KEYFRAMES,
  SHAKE_TIMING,
  WELCOME_HOLD_MS,
} from './motion';

const translateX = (k: Keyframe) => Number(/translateX\((-?\d+)px\)/.exec(String(k.transform))?.[1]);

describe('wrong-answer shake', () => {
  it('is a soft sway that starts and ends at rest', () => {
    const xs = SHAKE_KEYFRAMES.map(translateX);
    expect(xs[0]).toBe(0);
    expect(xs[xs.length - 1]).toBe(0);
    expect(Math.max(...xs.map(Math.abs))).toBeLessThanOrEqual(8);
    expect(SHAKE_TIMING.duration).toBe(400);
  });

  it('only animates transform (no colors, no layout)', () => {
    for (const k of [...SHAKE_KEYFRAMES, ...POP_KEYFRAMES]) {
      expect(Object.keys(k)).toEqual(['transform']);
    }
  });
});

describe('correct pop', () => {
  it('scales up to 1.06 and back', () => {
    expect(POP_KEYFRAMES.map((k) => k.transform)).toEqual(['scale(1)', 'scale(1.06)', 'scale(1)']);
    expect(POP_TIMING.duration).toBe(360);
  });
});

describe('screen and setup motion', () => {
  it('screen transitions and rise-in only touch opacity and transform properties', () => {
    for (const state of [...Object.values(SCREEN_TRANSITION), ...Object.values(RISE_IN)]) {
      for (const key of Object.keys(state)) {
        expect(['opacity', 'x', 'y', 'scale']).toContain(key);
      }
    }
  });
  it('setup shake is ±6px and returns to rest; welcome stays under a second', () => {
    expect(Math.max(...SETUP_SHAKE_X.map(Math.abs))).toBe(6);
    expect(SETUP_SHAKE_X.at(-1)).toBe(0);
    expect(WELCOME_HOLD_MS).toBeLessThan(1000);
  });
});

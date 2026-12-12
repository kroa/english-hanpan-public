import { describe, expect, it } from 'vitest';
import { isTalkAvailable } from './talkOpen';

describe('isTalkAvailable', () => {
  it('limits off: every scene is open, even an unknown id', () => {
    expect(isTalkAvailable('g3-hello', false)).toBe(true);
    expect(isTalkAvailable('g4-shop', false)).toBe(true);
  });
  it('limits on: only the free scene', () => {
    expect(isTalkAvailable('g3-hello', true)).toBe(true);
    expect(isTalkAvailable('g4-shop', true)).toBe(false);
    expect(isTalkAvailable('', true)).toBe(false);
  });
});

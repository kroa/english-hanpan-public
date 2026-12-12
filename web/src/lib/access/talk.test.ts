import { describe, expect, it } from 'vitest';
import { FREE_TALK_IDS, TASTER_TALK_ID, isTalkOpen } from './talk';

describe('talk access (ADR 0010: policy in code, not data)', () => {
  it('opens the free taster and nothing else yet', () => {
    expect(FREE_TALK_IDS).toContain(TASTER_TALK_ID);
    expect(isTalkOpen('g3-hello')).toBe(true);
    expect(isTalkOpen('g3-other')).toBe(false);
    expect(isTalkOpen('')).toBe(false);
  });
});

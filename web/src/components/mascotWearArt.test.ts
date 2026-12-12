import { describe, expect, it } from 'vitest';
import { wearArtIds, wearArtOf } from './mascotWearArt';

describe('wearArtOf', () => {
  it('has the drawing of each of the 25 wear items', () => {
    expect(wearArtIds()).toHaveLength(25);
    expect(wearArtOf('head-ribbon')).toContain('<path');
    expect(wearArtOf('head-crown')).toContain('<path');
    expect(wearArtOf('hand-trophy')).toContain('<path');
  });

  it.each(['__proto__', 'constructor', 'toString', 'hasOwnProperty', 'valueOf', '', 'head-ribbon ', 'nope'])('knows nothing about %j', (id) => {
    expect(wearArtOf(id)).toBeUndefined();
  });
});

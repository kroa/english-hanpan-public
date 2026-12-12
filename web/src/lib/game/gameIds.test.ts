import { describe, expect, it } from 'vitest';
import { DEFAULT_GAME, GAME_IDS, PICKABLE_GAME_IDS, isGameId, playableGame } from './gameIds';

describe('game ids (ADR 0013 8절, ADR 0018 PR3c)', () => {
  it('the home chips offer all three games again, dictation included', () => {
    expect(isGameId('dictation')).toBe(true);
    expect(GAME_IDS).toContain('dictation');
    expect(PICKABLE_GAME_IDS).toEqual(['listen', 'spelling', 'dictation']);
  });

  it('a saved choice is kept; nothing saved or an unknown game gives the default', () => {
    expect(playableGame('dictation')).toBe('dictation');
    expect(playableGame('spelling')).toBe('spelling');
    expect(playableGame('listen')).toBe('listen');
    expect(playableGame(undefined)).toBe(DEFAULT_GAME);
  });
});

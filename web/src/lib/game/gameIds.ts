/** Games a child can pick (ADR 0013 8절). A game's id is added here in the PR that adds its screen, so the home chips never show a game that is not there yet. */
export const GAME_IDS = ['listen', 'spelling', 'dictation'] as const;
export type GameId = (typeof GAME_IDS)[number];

/** The game used when the child has not picked one: 듣고 그림 고르기. */
export const DEFAULT_GAME: GameId = 'listen';

/**
 * Games offered on the home chips right now. All three since the handwriting sentence dictation landed (ADR 0018 PR3c);
 * a game being rebuilt is taken out here, and its saved choice falls back to DEFAULT_GAME.
 */
export const PICKABLE_GAME_IDS: readonly GameId[] = GAME_IDS;

export function isGameId(value: string): value is GameId {
  return (GAME_IDS as readonly string[]).includes(value);
}

/** The game "오늘의 한 판" starts: the saved choice when it is offered, else DEFAULT_GAME. */
export function playableGame(saved: GameId | undefined): GameId {
  return saved !== undefined && PICKABLE_GAME_IDS.includes(saved) ? saved : DEFAULT_GAME;
}

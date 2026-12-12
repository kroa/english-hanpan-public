import type { GameId } from './gameIds';

/** Full game names, shown under the "오늘의 한 판" button for the chosen game. */
export const GAME_FULL_NAMES: Readonly<Record<GameId, string>> = { listen: '그림 고르기', spelling: '철자 퍼즐', dictation: '받아쓰기' };

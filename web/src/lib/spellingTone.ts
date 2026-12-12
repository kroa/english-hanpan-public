/** Grade-group wording of the spelling game (docs/design/spelling-dictation.md 4절). Pure. No red/X wording, no blame. */
import type { GradeBand } from './grade';

export interface SpellingTone {
  /** Mascot bubble after a wrong tile; null = the face alone (1~2학년). */
  readonly wrongBubble: string | null;
  /** Mascot bubble when the answer is shown. */
  readonly revealBubble: string | null;
  /** The sound did not play: only 1~2학년 gets a line, the others solve it by picture and meaning. */
  readonly noSoundBubble: string | null;
  /** Confetti pieces on a right word (1~2: 12, 3~4: 8, 5~6: 4). */
  readonly confetti: number;
}

export const SPELLING_TONE: Readonly<Record<GradeBand, SpellingTone>> = {
  '1-2': { wrongBubble: null, revealBubble: null, noSoundBubble: '그림을 보고 맞혀 봐요', confetti: 12 },
  '3-4': { wrongBubble: '다시 해보자!', revealBubble: '이렇게 쓰는 거야', noSoundBubble: null, confetti: 8 },
  '5-6': { wrongBubble: '다시 해 볼까요?', revealBubble: '이렇게 써요', noSoundBubble: null, confetti: 4 },
};

/** The hint button's spoken name; the dots only show how many are left. */
export const HINT_LABEL = '힌트';
/** Right-word pause before the next question (ms), and after the answer was shown. */
export const SPELLING_ADVANCE_MS = 1300;
export const SPELLING_REVEAL_ADVANCE_MS = 1800;
/** A hint or a 3rd-miss glow lasts this long. */
export const GLOW_MS = 2000;

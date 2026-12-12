/** Grade-band wording and counts for home, game, result and limit screens (first-game-screens.md 1-7, 2-11, 3-6, 4-4). Pure. */
import type { GradeBand } from './grade';
import type { RoundStars } from './game/stars';

export interface GameTone {
  /** Locked pack bubble on home. */
  readonly lockedBubble: string;
  /** Button in the locked-pack panel. */
  readonly tryFreePack: string;
  /** Mascot bubble after a wrong tap. */
  readonly retryBubble: string;
  /** Mascot bubble when the answer is revealed. */
  readonly revealBubble: string;
  /** One-time notice when speech fails (reading mode). */
  readonly readingNotice: string;
  /**
   * Second line of that notice, by cause (lib/speech.ts soundFixFor). One short line each; names that must not
   * break across lines ("삼성 인터넷", "텍스트 음성 변환") use no-break spaces.
   */
  readonly readingHint: {
    /** Browser plays nothing (no speechSynthesis, or Brave-like empty voice list): another browser speaks. */
    readonly browser: string;
    /** No English voice in the phone's text-to-speech engine (e.g. Samsung TTS without English). */
    readonly device: string;
    /** On a PC (e.g. Brave desktop, or no English voice that plays): Chrome / Edge speak. */
    readonly browserPc: string;
  };
  /** Quit dialog explanation; null = no sentence (1~2학년). */
  readonly quitNote: string | null;
  /** Stars that fly to the progress dot on a correct answer. */
  readonly flyingStars: number;
  /** Wait after a correct answer before the next question (mirrors --advance-delay). */
  readonly advanceMs: number;
  /** Mascot jump on a correct answer in px (mirrors --jump-y). */
  readonly jumpY: number;
  /** Show the Korean meaning after a correct answer. */
  readonly showMeaning: boolean;
  /** Result title by stars. */
  readonly resultTitle: Readonly<Record<RoundStars, string>>;
  readonly knownTitle: string;
  readonly reviewTitle: string;
}

export const GAME_TONE: Readonly<Record<GradeBand, GameTone>> = {
  '1-2': {
    lockedBubble: '이건 어른과 함께!',
    tryFreePack: '해보기',
    retryBubble: '다시!',
    revealBubble: '이거야!',
    readingNotice: '글자를 보고 골라요',
    readingHint: {
      browser: 'Chrome, 삼성\u00a0인터넷은 소리가 나요',
      device: '설정에서 영어 음성을 설치하면 소리가 나요',
      browserPc: 'Chrome, Edge는 소리가 나요',
    },
    quitNote: null,
    flyingStars: 3,
    advanceMs: 1500,
    jumpY: -20,
    showMeaning: false,
    resultTitle: { 3: '대단해!', 2: '잘했어!', 1: '다 했어!' },
    knownTitle: '알고 있어요',
    reviewTitle: '다시 봐요',
  },
  '3-4': {
    lockedBubble: '이건 어른과 함께!',
    tryFreePack: '무료 팩 해보기',
    retryBubble: '다시 해보자!',
    revealBubble: '이거야!',
    readingNotice: '소리가 안 나요. 글자를 보고 골라요',
    readingHint: {
      browser: 'Chrome이나 삼성\u00a0인터넷에서 열면 소리가 나요',
      device: '설정 > 텍스트\u00a0음성\u00a0변환에 영어를 설치하면 소리가 나요',
      browserPc: 'Chrome이나 Edge에서 열면 소리가 나요',
    },
    quitNote: '지금 나가면 이 판은 저장되지 않아요',
    flyingStars: 2,
    advanceMs: 1300,
    jumpY: -16,
    showMeaning: true,
    resultTitle: { 3: '대단해!', 2: '잘했어!', 1: '끝까지 했어!' },
    knownTitle: '알고 있는 단어',
    reviewTitle: '다시 볼 단어',
  },
  '5-6': {
    lockedBubble: '부모님과 함께 열 수 있어요',
    tryFreePack: '무료 팩 해보기',
    retryBubble: '한 번 더!',
    revealBubble: '정답은 이거야',
    readingNotice: '소리가 안 나요. 글자를 보고 골라 봐요',
    readingHint: {
      browser: 'Chrome이나 삼성\u00a0인터넷으로 열면 소리가 나요',
      device: '설정 > 텍스트\u00a0음성\u00a0변환에 영어를 설치하면 소리가 나요',
      browserPc: 'Chrome이나 Edge로 열면 소리가 나요',
    },
    quitNote: '지금 나가면 이 판 기록이 사라져요',
    flyingStars: 1,
    advanceMs: 1100,
    jumpY: -8,
    showMeaning: true,
    resultTitle: { 3: '완벽해!', 2: '좋아!', 1: '클리어!' },
    knownTitle: '알고 있는 단어',
    reviewTitle: '다시 볼 단어',
  },
};

/** Result score line under "4 / 5": none for 1~2, first-try wording for 3~4, percent for 5~6 (integer). */
export function scoreNote(band: GradeBand, correct: number, total: number): string | null {
  if (band === '1-2') return null;
  if (band === '3-4') return '첫 번에 맞힌 문제';
  const percent = total === 0 ? 0 : Math.floor((correct * 100) / total);
  return `정답률 ${percent}%`;
}

/** Home CTA second line. */
export function playsLeftLabel(left: number): string {
  return left > 0 ? `오늘 ${left}판 남았어요` : '내일 또 만나요';
}

/** Grade-band wording and counts for the conversation screens (conversation-screens.md 1~6절). Pure. */
import type { GradeBand } from './grade';

export interface TalkTone {
  /** Home entry card title. */
  readonly entryTitle: string;
  /** Home entry card second line; null = none (1~2학년). */
  readonly entrySub: string | null;
  /** Korean is never on screen (1~2학년). */
  readonly noKorean: boolean;
  /** Intro title shows the English title only (1~2학년). */
  readonly titleEnOnly: boolean;
  /** Listen buttons are icon-only circles (1~2학년). */
  readonly iconOnlyListen: boolean;
  readonly retryBubble: string;
  readonly revealBubble: string;
  readonly practiceLabel: string;
  readonly practiceDone: string;
  /** Result card titles. */
  readonly practicedTitle: string;
  readonly wordsTitle: string;
  /** Quit dialog explanation; null = none. */
  readonly quitNote: string | null;
  /** Wait after Mongle's reply before the next turn. */
  readonly advanceMs: number;
  /** Mascot jump on a right answer, px. */
  readonly jumpY: number;
  /** Small confetti on a right answer. */
  readonly answerConfetti: number;
  /** Result confetti for 3 stars (2 stars = half, 1 star = none). */
  readonly resultConfetti: number;
}

export const TALK_TONE: Readonly<Record<GradeBand, TalkTone>> = {
  '1-2': {
    entryTitle: '몽글이랑!',
    entrySub: null,
    noKorean: true,
    titleEnOnly: true,
    iconOnlyListen: true,
    retryBubble: '다시!',
    revealBubble: '이거야!',
    practiceLabel: '따라 해요!',
    practiceDone: '했어요!',
    practicedTitle: '말해 본 말',
    wordsTitle: '나온 말',
    quitNote: null,
    advanceMs: 1500,
    jumpY: -20,
    answerConfetti: 4,
    resultConfetti: 12,
  },
  '3-4': {
    entryTitle: '몽글이랑 이야기해요',
    entrySub: '영어 대화 3분',
    noKorean: false,
    titleEnOnly: false,
    iconOnlyListen: false,
    retryBubble: '다시 해보자!',
    revealBubble: '이거야!',
    practiceLabel: '따라 말해 봐요',
    practiceDone: '했어요',
    practicedTitle: '오늘 말해 본 표현',
    wordsTitle: '오늘 나온 단어',
    quitNote: '지금 나가면 이 대화는 저장되지 않아요',
    advanceMs: 1300,
    jumpY: -16,
    answerConfetti: 4,
    resultConfetti: 10,
  },
  '5-6': {
    entryTitle: '몽글이랑 이야기해요',
    entrySub: '영어 대화 3분',
    noKorean: false,
    titleEnOnly: false,
    iconOnlyListen: false,
    retryBubble: '한 번 더!',
    revealBubble: '이거야!',
    practiceLabel: '따라 말해 봐요',
    practiceDone: '했어요',
    practicedTitle: '오늘 말해 본 표현',
    wordsTitle: '오늘 나온 단어',
    quitNote: '지금 나가면 이 대화 기록이 사라져요',
    advanceMs: 1100,
    jumpY: -8,
    answerConfetti: 3,
    resultConfetti: 6,
  },
};

/** Result confetti by stars: 3 = all, 2 = half, 1 = none (conversation-screens.md 5절). */
export function talkResultConfetti(band: GradeBand, stars: 1 | 2 | 3): number {
  const full = TALK_TONE[band].resultConfetti;
  return stars === 3 ? full : stars === 2 ? Math.floor(full / 2) : 0;
}

/** Home card second line: the next scene's title (no Korean for 1~2학년). */
export function talkEntrySub(band: GradeBand, scene: { readonly icon: string; readonly titleKo: string; readonly titleEn: string }): string {
  return `${scene.icon} ${TALK_TONE[band].noKorean ? scene.titleEn : scene.titleKo}`;
}

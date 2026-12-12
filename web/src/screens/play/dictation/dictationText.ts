/**
 * Words on the handwriting dictation screens (dictation-game.md 4·6·13-1절, sentence-dictation-v2.md 3절).
 * Legal memo 2026-12-06: no "정답률·점수·실력 향상·성취도·AI가 확인"; the honesty line stops at "고마워" (no
 * star deals, no scolding). dictationText.test.ts checks this file for the banned words.
 */
import type { Grade, GradeBand } from '../../../lib/grade';

export const DICTATION_TEXT = {
  readyLine: '잘 듣고 공책에 써 보자!',
  /** The writing line for every grade: a plain fact, no claim that the meaning makes it easier (legal memo 13-1절). */
  listen: '뜻을 보면서 잘 들어 보자!',
  /** Grade 6 only: the word count under the bubble line (no help on the paper). */
  wordCount: (n: number) => `${String(n)}단어 문장이에요`,
  listening: '듣는 중',
  empty: '아직 안 썼어요! 들은 대로 써 볼까?',
  full: '공책이 꽉 찼어! 지우고 작게 써 볼까?',
  compare: '글씨가 삐뚤어도 괜찮아, 글자만 맞으면 돼.',
  /** Grade 6: capitals and the end mark count (dictation-game.md 6-1절). */
  compareCaps: '글자가 맞는지만 봐 줘! 대문자랑 마침표도 맞았는지 봐 줘!',
  again: '좋아, 한 번 더 써 보자!',
  praise: { '1-2': '와, 잘 썼어!', '3-4': '잘 썼어!', '5-6': '좋아!' } satisfies Record<GradeBand, string>,
  praiseSecond: '다시 써서 맞혔어! 대단해!',
  thanks: '솔직하게 말해 줘서 고마워.',
  together: '같이 써 볼까?',
  copyDash: '점선 위에 따라 써요',
  copyFaint: '연한 글씨 위에 따라 써요',
  replay: '다시 눌러 볼까?',
  tryChunks: '끊어 듣기로 들어 볼까?',
  noSound: '이 기기는 소리가 안 나요. 철자 퍼즐을 해 볼까요?',
  noSoundSpelling: '철자 퍼즐',
  noSoundHome: '홈으로',
  done: '다 썼어요',
  next: '다음',
  right: '맞았어요',
  retry: '다시 쓸래요',
  wrong: '틀렸어요',
  overlay: '겹쳐 보기',
  answerTag: '정답',
  mineTag: '내 글씨',
  slower: '아주 천천히',
  slow: '천천히',
  chunks: '끊어 듣기',
  listenAgain: '문장 다시 듣기',
} as const;

/** The bubble line while writing: every grade says the same; grade 6 adds the word count. */
export function writeLine(grade: Grade, words: number): { text: string; hint?: string | undefined } {
  return grade === 6 ? { text: DICTATION_TEXT.listen, hint: DICTATION_TEXT.wordCount(words) } : { text: DICTATION_TEXT.listen };
}

/** The bubble line on the comparison: grade 6 is told about capitals and the end mark. */
export function compareLine(grade: Grade): { text: string } {
  return { text: grade === 6 ? DICTATION_TEXT.compareCaps : DICTATION_TEXT.compare };
}

/** The keyboard alternative, grades 3~6 (dictation-game.md 4-3·6-1절, ADR 0018 9절). It checks itself, so its lines may say 맞았어. */
export const KEYS_TEXT = {
  toKeyboard: '키보드로 쓰기',
  toKeyboardLabel: '키보드로 쓰기 (손글씨가 어려울 때)',
  toHand: '손글씨로 쓰기',
  listen: '잘 듣고 키보드로 써 보자!',
  check: '확인',
  hint: '힌트',
  empty: '아직 빈 단어가 있어! 다 써 볼까?',
  wrong: '한 번 더 들어볼까?',
  almost: '거의 다 왔어! 대문자랑 마침표를 확인해 볼까?',
  right: '짠! 잘했어!',
  reveal: '이렇게 쓰는 거야',
  next: '다음',
} as const;

/** The result card (dictation-game.md 4-1절 7번, legal memo 2절: "스스로 확인한 결과", never a score or a rate). */
export const SELF_CHECK_TEXT = {
  title: '스스로 확인한 결과',
  right: '맞았어요',
  second: '다시 써서 맞음',
  wrong: '틀렸어요',
  foot: '내가 직접 확인한 결과예요.',
  firstTry: (n: number, total: number) => `처음에 맞았어요 ${String(n)}/${String(total)} (스스로 확인)`,
  written: (n: number) => `오늘 쓴 문장 ${String(n)}개`,
  reviewTitle: '다시 볼 문장',
} as const;

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DICTATION_TEXT, KEYS_TEXT, SELF_CHECK_TEXT, compareLine, writeLine } from './dictationText';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Every string a child or parent sees on the handwriting dictation screens and its result card. */
function allText(): string {
  const values = (o: object): unknown[] => Object.values(o).flatMap((v: unknown) => (v && typeof v === 'object' ? values(v) : [v]));
  return [...values(DICTATION_TEXT), ...values(KEYS_TEXT), ...values(SELF_CHECK_TEXT)]
    .map((v) => (typeof v === 'function' ? (v as (a: number, b: number) => string)(3, 6) : String(v)))
    .join('\n');
}

describe('dictation wording (legal memo 2026-12-06, dictation-game.md 13-1절)', () => {
  // "AI" as a word only (FAILS_FOR_NO_SOUND is not a claim).
  it.each(['정답률', '점수', '실력', '향상', '성취도', '정확도', '(^|[^A-Za-z])AI([^A-Za-z]|$)', '채점', '거짓말', '정직하면', '별을 줄', '첫 시도 정답'])('never says /%s/', (word) => {
    const banned = new RegExp(word);
    expect(allText()).not.toMatch(banned);
    for (const file of ['./DictationScreen.tsx', './DictationCompare.tsx', './DictationWriting.tsx', './DictationKeys.tsx', '../../result/SelfCheckSummary.tsx']) {
      expect(read(file)).not.toMatch(banned);
    }
  });

  it('the honesty line stops at thanks; the result is "스스로 확인한 결과"', () => {
    expect(DICTATION_TEXT.thanks).toBe('솔직하게 말해 줘서 고마워.');
    expect(SELF_CHECK_TEXT.title).toBe('스스로 확인한 결과');
    expect(SELF_CHECK_TEXT.firstTry(4, 6)).toBe('처음에 맞았어요 4/6 (스스로 확인)');
    expect(SELF_CHECK_TEXT.written(5)).toBe('오늘 쓴 문장 5개');
  });

  it('the three choices are named as the spec says', () => {
    expect([DICTATION_TEXT.right, DICTATION_TEXT.retry, DICTATION_TEXT.wrong]).toEqual(['맞았어요', '다시 쓸래요', '틀렸어요']);
  });
});

describe('keyboard alternative wording (dictation-game.md 4-3·6-1절)', () => {
  it('the chip, the grade 6 notice and the soft lines are as the spec says', () => {
    expect(KEYS_TEXT.toKeyboard).toBe('키보드로 쓰기');
    expect(KEYS_TEXT.almost).toBe('거의 다 왔어! 대문자랑 마침표를 확인해 볼까?');
    // The keyboard notice never shows in the handwriting comparison and vice versa.
    expect(DICTATION_TEXT.compareCaps).not.toBe(KEYS_TEXT.almost);
  });
});

describe('easier dictation wording (dictation-game.md 2-3·2-4절)', () => {
  it('writing line is the same for every grade; grade 6 adds the word count', () => {
    for (const g of [1, 2, 3, 4, 5] as const) expect(writeLine(g, 4)).toEqual({ text: '뜻을 보면서 잘 들어 보자!' });
    expect(writeLine(6, 5)).toEqual({ text: '뜻을 보면서 잘 들어 보자!', hint: '5단어 문장이에요' });
  });

  it('comparison line: grades 1~5 say crooked writing is fine; grade 6 asks for capitals and the end mark; no old line', () => {
    for (const g of [1, 2, 3, 4, 5] as const) expect(compareLine(g).text).toBe('글씨가 삐뚤어도 괜찮아, 글자만 맞으면 돼.');
    expect(compareLine(6).text).toBe('글자가 맞는지만 봐 줘! 대문자랑 마침표도 맞았는지 봐 줘!');
    expect(allText()).not.toContain('솔직하게 골라');
  });
});

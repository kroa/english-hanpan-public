import { describe, expect, it } from 'vitest';
import { TALK_TONE, talkEntrySub, talkResultConfetti } from './talkTone';

describe('talk tone (conversation-screens.md 6절)', () => {
  it('1~2학년: no Korean, English title, icon-only listen buttons, no quit note', () => {
    expect(TALK_TONE['1-2']).toMatchObject({ noKorean: true, titleEnOnly: true, iconOnlyListen: true, quitNote: null, entrySub: null });
    expect(TALK_TONE['3-4'].noKorean).toBe(false);
    expect(TALK_TONE['5-6'].noKorean).toBe(false);
  });

  it('keeps the per-grade timings and bubbles', () => {
    expect([TALK_TONE['1-2'].advanceMs, TALK_TONE['3-4'].advanceMs, TALK_TONE['5-6'].advanceMs]).toEqual([1500, 1300, 1100]);
    expect([TALK_TONE['1-2'].jumpY, TALK_TONE['3-4'].jumpY, TALK_TONE['5-6'].jumpY]).toEqual([-20, -16, -8]);
    expect([TALK_TONE['1-2'].retryBubble, TALK_TONE['3-4'].retryBubble, TALK_TONE['5-6'].retryBubble]).toEqual([
      '다시!',
      '다시 해보자!',
      '한 번 더!',
    ]);
  });

  it('result confetti: 3 stars all, 2 half, 1 none', () => {
    expect([3, 2, 1].map((s) => talkResultConfetti('1-2', s as 1 | 2 | 3))).toEqual([12, 6, 0]);
    expect([3, 2, 1].map((s) => talkResultConfetti('3-4', s as 1 | 2 | 3))).toEqual([10, 5, 0]);
    expect([3, 2, 1].map((s) => talkResultConfetti('5-6', s as 1 | 2 | 3))).toEqual([6, 3, 0]);
  });

  it('home card second line is the scene title; 1~2학년 never shows Korean', () => {
    const scene = { icon: '👋', titleKo: '몽글이랑 인사해요', titleEn: 'Say Hi to Mongle' };
    expect(talkEntrySub('1-2', scene)).toBe('👋 Say Hi to Mongle');
    expect(talkEntrySub('3-4', scene)).toBe('👋 몽글이랑 인사해요');
    expect(talkEntrySub('5-6', scene)).toBe('👋 몽글이랑 인사해요');
  });
});

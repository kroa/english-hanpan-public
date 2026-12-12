import { describe, expect, it } from 'vitest';
import { GAME_TONE, playsLeftLabel, scoreNote } from './gameTone';

describe('gameTone', () => {
  it('stars that fly and meaning per grade', () => {
    expect([GAME_TONE['1-2'].flyingStars, GAME_TONE['3-4'].flyingStars, GAME_TONE['5-6'].flyingStars]).toEqual([3, 2, 1]);
    expect(GAME_TONE['1-2'].showMeaning).toBe(false);
    expect(GAME_TONE['1-2'].quitNote).toBeNull();
    expect([GAME_TONE['1-2'].advanceMs, GAME_TONE['3-4'].advanceMs, GAME_TONE['5-6'].advanceMs]).toEqual([1500, 1300, 1100]);
    expect([GAME_TONE['1-2'].jumpY, GAME_TONE['3-4'].jumpY, GAME_TONE['5-6'].jumpY]).toEqual([-20, -16, -8]);
  });

  it('never uses punishing words', () => {
    const all = JSON.stringify(GAME_TONE);
    for (const word of ['틀렸', '실패', '오답', '땡']) expect(all.includes(word)).toBe(false);
  });

  it.each(['1-2', '3-4', '5-6'] as const)('grade %s: reading notice says how to get sound, one line each', (g) => {
    const plain = (t: string) => t.replace(/\u00a0/g, ' ');
    const browser = plain(GAME_TONE[g].readingHint.browser);
    const device = plain(GAME_TONE[g].readingHint.device);
    expect(browser).toContain('Chrome');
    expect(browser).toContain('삼성 인터넷');
    expect(device).toContain('설정');
    expect(device).toContain('영어');
    for (const hint of [browser, device]) {
      expect(hint).toMatch(/소리가 나요$/);
      expect(hint).not.toContain('\n');
    }
    const pc = GAME_TONE[g].readingHint.browserPc;
    expect(pc).toContain('Chrome');
    expect(pc).toContain('Edge');
    expect(pc).toMatch(/소리가 나요$/);
    // product names never split across lines
    expect(GAME_TONE[g].readingHint.browser).toContain('삼성\u00a0인터넷');
  });

  it('score note per grade, integer percent', () => {
    expect(scoreNote('1-2', 4, 5)).toBeNull();
    expect(scoreNote('3-4', 4, 8)).toBe('첫 번에 맞힌 문제');
    expect(scoreNote('5-6', 8, 10)).toBe('정답률 80%');
    expect(scoreNote('5-6', 2, 3)).toBe('정답률 66%');
    expect(scoreNote('5-6', 0, 0)).toBe('정답률 0%');
  });

  it('plays left label', () => {
    expect(playsLeftLabel(3)).toBe('오늘 3판 남았어요');
    expect(playsLeftLabel(1)).toBe('오늘 1판 남았어요');
    expect(playsLeftLabel(0)).toBe('내일 또 만나요');
  });
});

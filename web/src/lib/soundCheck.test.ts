import { describe, expect, it } from 'vitest';
import type { VoiceLike } from './speech';
import {
  LATENCY_TESTS,
  MONGLE_LINE,
  VERDICT_TEXT,
  firstClause,
  formatLatency,
  logLine,
  pushLatency,
  summarizeVoices,
  voiceVerdict,
} from './soundCheck';

const v = (lang: string, name: string, localService = true): VoiceLike => ({ lang, name, localService, default: false });

describe('soundCheck', () => {
  it('summarizes English voices, the picked one and languages (Samsung forms included)', () => {
    const s = summarizeVoices([v('ko_KR', 'ko1'), v('ko-KR', 'ko2'), v('eng_USA', 'sam-us'), v('en-GB', 'gb')]);
    expect(s.total).toBe(4);
    expect(s.english.map((x) => x.name)).toEqual(['sam-us', 'gb']);
    expect(s.picked?.name).toBe('sam-us');
    expect(s.languages).toEqual([
      { lang: 'ko-kr', count: 2 },
      { lang: 'en-gb', count: 1 },
      { lang: 'eng-usa', count: 1 },
    ]);
  });

  it('verdicts: unsupported, empty list, no English, English', () => {
    expect(voiceVerdict(false, summarizeVoices([]))).toBe('unsupported');
    expect(voiceVerdict(true, summarizeVoices([]))).toBe('no_voices');
    expect(voiceVerdict(true, summarizeVoices([v('ko-KR', 'k')]))).toBe('no_english');
    expect(voiceVerdict(true, summarizeVoices([v('en-US', 'e')]))).toBe('has_english');
    expect(VERDICT_TEXT.no_english).toContain('텍스트 음성 변환');
  });

  it('log lines are relative, rounded and never negative', () => {
    expect(logLine(12.6, 'start')).toBe('13ms start');
    expect(logLine(-3, 'error', 'not-allowed')).toBe('0ms error (not-allowed)');
  });
});

describe('T117 latency measurement helpers', () => {
  it('cuts the first clause at a comma or period', () => {
    expect(firstClause("I'm at the station. How do I get to the library?")).toBe("I'm at the station.");
    expect(firstClause('Hi, friend! I am lost.')).toBe('Hi,');
    expect(firstClause('No cut here')).toBe('No cut here');
    expect(firstClause('')).toBe('');
  });

  it('uses a word, the Mongle line and a shorter first clause', () => {
    const [word, line, clause] = LATENCY_TESTS;
    expect(word?.text).toBe('dog');
    expect(line?.text).toBe(MONGLE_LINE);
    expect(clause?.text.length).toBeLessThan(MONGLE_LINE.length);
  });

  it('keeps the newest 3 rounded results and never goes negative', () => {
    expect(pushLatency([], 12.6)).toEqual([13]);
    expect(pushLatency([3, 2, 1], 4)).toEqual([4, 3, 2]);
    expect(pushLatency([1], -5)).toEqual([0, 1]);
    const src = [1, 2];
    pushLatency(src, 9);
    expect(src).toEqual([1, 2]);
  });

  it('formats a missing result as a dash', () => {
    expect(formatLatency(undefined)).toBe('-');
    expect(formatLatency(840)).toBe('840ms');
  });
});

import { describe, expect, it } from 'vitest';
import { DEFAULT_VOICE_PRACTICE_ENABLED, VOICE_PRACTICE_ENABLED } from './voicePracticeConfig';
import { BODY_NO_SEND, BODY_SHORT, MIC_HELP_STEPS_BY_PLATFORM, micHelpPlatform, voiceTone } from './voiceTone';

describe('voice practice wording (speak-practice-screens.md 3·7절, 표시 정책)', () => {
  it('guide sheet: title, body, extra line by grade', () => {
    expect(voiceTone('1-2')).toMatchObject({ guideTitle: '내 목소리 들어 봐요!', guideBody: BODY_SHORT, guideNote: null });
    expect(voiceTone('3-4')).toMatchObject({ guideTitle: '마이크로 내 목소리를 들어 봐요!', guideBody: BODY_SHORT, guideNote: '혼자 조용한 곳에서 해요.' });
    expect(voiceTone('5-6')).toMatchObject({ guideTitle: '내 목소리 들어 보기', guideNote: '혼자 조용한 곳에서 해요.' });
    for (const band of ['1-2', '3-4', '5-6'] as const) {
      expect(voiceTone(band)).toMatchObject({ guideYes: '말해 볼래요', guideNo: '안 할래요' });
    }
  });

  it('the full "저장·전송" wording only once the no-send E2E is in place (보안 정책)', () => {
    expect(voiceTone('5-6', true).guideBody).toBe(BODY_NO_SEND);
    expect(voiceTone('5-6', false).guideBody).toBe(BODY_SHORT);
    expect(voiceTone('3-4', true).guideBody).toBe(BODY_SHORT);
    expect(BODY_SHORT).toBe('녹음은 저장되지 않아요. 끝나면 사라져요.');
  });

  it('1~2학년: bigger record button, one-line recording sign, icon-only retry, fewest words', () => {
    expect(voiceTone('1-2')).toMatchObject({ recordLabel: '말해 봐요!', bigRecord: true, recordingTitle: '녹음 중!', recordingNote: null, retryPill: false });
    expect(voiceTone('3-4')).toMatchObject({ recordLabel: '말해 보기', bigRecord: false, recordingTitle: '녹음 중', recordingNote: '다 말하면 눌러요', retryPill: true });
    expect(voiceTone('1-2').fallbackNote).toBe('소리 내어 말해요!');
    expect(voiceTone('5-6').fallbackNote).toBe('마이크 없이 소리 내어 말해 봐요');
  });

  it('the feature is on by default (one switch, 정책 결정)', () => {
    expect(DEFAULT_VOICE_PRACTICE_ENABLED).toBe(true);
    expect(VOICE_PRACTICE_ENABLED).toBe(true);
  });
});

describe('micHelpPlatform: 기기 구분', () => {
  const UA = {
    winChrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15',
    iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
    androidTablet: 'Mozilla/5.0 (Linux; Android 13; Lenovo TB-J606F) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    androidPhone: 'Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
    linux: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
  };
  it('classifies UA samples', () => {
    expect(micHelpPlatform(UA.winChrome)).toBe('windows');
    expect(micHelpPlatform(UA.macChrome, undefined, 0)).toBe('mac');
    expect(micHelpPlatform(UA.macSafari, undefined, 0)).toBe('mac');
    expect(micHelpPlatform(UA.iphone, undefined, 5)).toBe('ios');
    expect(micHelpPlatform(UA.androidTablet, { platform: 'Android', mobile: false }, 5)).toBe('android');
    expect(micHelpPlatform(UA.androidPhone)).toBe('android');
    expect(micHelpPlatform(UA.linux)).toBe('other');
    expect(micHelpPlatform('')).toBe('other');
    expect(micHelpPlatform('whatever', { platform: 'Windows' })).toBe('windows');
  });
  it('iPadOS desktop UA: touch points decide (boundary 1 vs 2)', () => {
    expect(micHelpPlatform(UA.macSafari, undefined, 1)).toBe('mac');
    expect(micHelpPlatform(UA.macSafari, undefined, 2)).toBe('ios');
    expect(micHelpPlatform(UA.macSafari, { platform: 'macOS' }, 5)).toBe('ios');
  });
  it('every platform: at most 4 steps, last step is the same, no "태블릿 설정"', () => {
    for (const steps of Object.values(MIC_HELP_STEPS_BY_PLATFORM)) {
      expect(steps.length).toBeGreaterThanOrEqual(3);
      expect(steps.length).toBeLessThanOrEqual(4);
      expect(steps[steps.length - 1]).toBe('돌아와서 다시 "말해 보기"');
      expect(steps.join('')).not.toContain('태블릿');
    }
    expect(MIC_HELP_STEPS_BY_PLATFORM.android[0]).toBe('기기 설정 → 앱 → Chrome → 권한 → 마이크 → "앱 사용 중에만 허용"');
  });
});

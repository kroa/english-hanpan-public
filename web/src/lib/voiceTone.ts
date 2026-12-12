/** Grade-band wording for 따라 말하기 녹음 (speak-practice-screens.md 3·4·6·7절, 표시 정책). Pure. */
import type { GradeBand } from './grade';
import { NO_SEND_COPY_VERIFIED } from './voicePracticeConfig';

export interface VoiceTone {
  /** Record button label. */
  readonly recordLabel: string;
  /** Record button: bigger (72px) with a 32px icon (1~2학년). */
  readonly bigRecord: boolean;
  /** Guide sheet before the first permission request of a round. */
  readonly guideTitle: string;
  readonly guideBody: string;
  /** Extra line (3~6학년); null = none. */
  readonly guideNote: string | null;
  readonly guideYes: string;
  readonly guideNo: string;
  /** Recording panel: first line, second line (null = none). */
  readonly recordingTitle: string;
  readonly recordingNote: string | null;
  /** "다시 녹음": a labelled pill (3~6학년) or an icon circle (1~2학년). */
  readonly retryPill: boolean;
  /** One-line notice when the microphone can't be used this round. */
  readonly fallbackNote: string;
  /** One line when "했어요" is tapped before recording; null = no words (1~2학년: the mic icon speaks). */
  readonly lockNote: string | null;
}

/** original wording. */
export const BODY_SHORT = '녹음은 저장되지 않아요. 끝나면 사라져요.';
/** 5~6학년 full wording: only with the M3 E2E (NO_SEND_COPY_VERIFIED). */
export const BODY_NO_SEND = '녹음은 이 기기에서만 재생되고, 저장·전송되지 않아요.';
const NOTE_QUIET = '혼자 조용한 곳에서 해요.';

export function voiceTone(band: GradeBand, noSendVerified: boolean = NO_SEND_COPY_VERIFIED): VoiceTone {
  const common = { guideYes: '말해 볼래요', guideNo: '안 할래요' } as const;
  if (band === '1-2') {
    return {
      ...common,
      recordLabel: '말해 봐요!',
      bigRecord: true,
      guideTitle: '내 목소리 들어 봐요!',
      guideBody: BODY_SHORT,
      guideNote: null,
      recordingTitle: '녹음 중!',
      recordingNote: null,
      retryPill: false,
      fallbackNote: '소리 내어 말해요!',
      lockNote: null,
    };
  }
  return {
    ...common,
    recordLabel: '말해 보기',
    bigRecord: false,
    guideTitle: band === '3-4' ? '마이크로 내 목소리를 들어 봐요!' : '내 목소리 들어 보기',
    guideBody: band === '5-6' && noSendVerified ? BODY_NO_SEND : BODY_SHORT,
    guideNote: NOTE_QUIET,
    recordingTitle: '녹음 중',
    recordingNote: '다 말하면 눌러요',
    retryPill: true,
    fallbackNote: '마이크 없이 소리 내어 말해 봐요',
    lockNote: band === '3-4' ? '먼저 말해 보기를 눌러요' : '먼저 녹음해 보세요',
  };
}

/** 마이크 켜는 방법 (parent-facing, the same for every grade). Order: system permission first. */
export const MIC_HELP_BUTTON = '마이크 켜는 방법';
export const MIC_HELP_TITLE = '마이크 켜는 방법';
const MIC_HELP_LAST = '돌아와서 다시 "말해 보기"';
export type MicHelpPlatform = 'android' | 'ios' | 'windows' | 'mac' | 'other';
/** 플랫폼별 단계 (부모용, 4단계 이내). 마지막 단계는 모두 같다. */
export const MIC_HELP_STEPS_BY_PLATFORM: Record<MicHelpPlatform, readonly string[]> = {
  android: [
    '기기 설정 → 앱 → Chrome → 권한 → 마이크 → "앱 사용 중에만 허용"',
    'Chrome 주소창 왼쪽 아이콘 → 권한 → 마이크 허용',
    '화면 필터·떠 있는 창·사이드바 기능을 잠시 끄기',
    MIC_HELP_LAST,
  ],
  ios: [
    'iPhone·iPad 설정 → Safari(또는 Chrome) → 마이크 → 허용',
    '주소창의 "aA" 또는 웹사이트 설정 → 마이크 → 허용',
    MIC_HELP_LAST,
  ],
  windows: [
    '주소창 왼쪽 아이콘 → 사이트 설정 → 마이크 허용',
    'Windows 설정 → 개인 정보 → 마이크 → 데스크톱 앱 허용',
    '마이크가 컴퓨터에 연결되어 있는지 확인',
    MIC_HELP_LAST,
  ],
  mac: [
    '주소창 왼쪽 아이콘 → 마이크 허용',
    '시스템 설정 → 개인정보 보호 및 보안 → 마이크 → 사용 중인 브라우저 켜기',
    MIC_HELP_LAST,
  ],
  other: [
    '브라우저 주소창 왼쪽 아이콘 → 사이트 설정 → 마이크 허용',
    '기기 설정에서 브라우저의 마이크 사용이 켜져 있는지 확인',
    '마이크가 연결되어 있는지 확인',
    MIC_HELP_LAST,
  ],
};

/**
 * 어떤 기기인지 구분한다 (순수 함수: navigator는 화면에서 넣어 준다).
 * iPadOS 13+는 Mac 데스크톱 UA를 쓰므로 터치 지점이 2개 이상이면 iOS로 본다.
 */
export function micHelpPlatform(ua: string, uaData?: { platform?: string; mobile?: boolean }, maxTouchPoints = 0): MicHelpPlatform {
  const dataPlatform = (uaData?.platform ?? '').toLowerCase();
  if (/iphone|ipad|ipod/i.test(ua)) return 'ios';
  if (/android/i.test(ua) || dataPlatform === 'android') return 'android';
  if (/windows/i.test(ua) || dataPlatform === 'windows') return 'windows';
  if (/macintosh|mac os x/i.test(ua) || dataPlatform === 'macos') return maxTouchPoints > 1 ? 'ios' : 'mac';
  return 'other';
}
export const MIC_HELP_CLOSE = '알겠어요';

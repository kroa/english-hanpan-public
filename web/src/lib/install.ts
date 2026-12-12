/**
 * "앱으로 설치" button rules (docs/design/install-button.md 4절). Pure: the browser facts are passed in.
 * No service worker anywhere (보안 정책); this only decides whether to show the button and which flow it opens.
 */

export const INSTALL_HIDE_DAYS = 7;
export const INSTALL_HIDE_MS = INSTALL_HIDE_DAYS * 24 * 60 * 60 * 1000;
/** localStorage key: epoch ms of the last "dismissed" answer. */
export const INSTALL_DISMISSED_KEY = 'hanpan:install-dismissed';

export type InstallMode = 'prompt' | 'ios' | 'hidden';

export interface InstallFacts {
  /** A `beforeinstallprompt` event is being held. */
  readonly hasPrompt: boolean;
  /** Opened as an installed app (display-mode standalone, or iOS navigator.standalone). */
  readonly standalone: boolean;
  readonly iosSafari: boolean;
  /** Epoch ms of a dismissed prompt, or null. */
  readonly dismissedAt: number | null;
  readonly now: number;
}

/** True while the 7-day quiet period after a dismissal runs. Exactly 7 days later it is over. */
export function isDismissedRecently(dismissedAt: number | null, now: number): boolean {
  if (dismissedAt === null || !Number.isFinite(dismissedAt)) return false;
  const age = now - dismissedAt;
  return age >= 0 && age < INSTALL_HIDE_MS;
}

export function installMode(f: InstallFacts): InstallMode {
  if (f.standalone) return 'hidden';
  if (f.hasPrompt) return isDismissedRecently(f.dismissedAt, f.now) ? 'hidden' : 'prompt';
  return f.iosSafari ? 'ios' : 'hidden';
}

const IOS_OTHER_BROWSERS = /CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|FBAN|FBAV|Instagram|Line\/|KAKAOTALK|NAVER/i;

/** iPhone/iPad Safari (iPadOS reports a Mac platform with touch points). Other iOS browsers and in-app views: false. */
export function isIosSafari(userAgent: string, platform: string, maxTouchPoints: number): boolean {
  const iosDevice = /iPhone|iPad|iPod/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
  return iosDevice && /Safari/.test(userAgent) && !IOS_OTHER_BROWSERS.test(userAgent);
}

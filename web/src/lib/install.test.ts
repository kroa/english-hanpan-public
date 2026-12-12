import { describe, expect, it } from 'vitest';
import { INSTALL_HIDE_MS, installMode, isDismissedRecently, isIosSafari, type InstallFacts } from './install';

const NOW = 1_800_000_000_000;
const base: InstallFacts = { hasPrompt: false, standalone: false, iosSafari: false, dismissedAt: null, now: NOW };

describe('installMode (install-button.md 4절)', () => {
  it('shows with a saved prompt, hides without any signal', () => {
    expect(installMode({ ...base, hasPrompt: true })).toBe('prompt');
    expect(installMode(base)).toBe('hidden');
  });
  it('hides when already opened as an app, even with a prompt or on iOS', () => {
    expect(installMode({ ...base, hasPrompt: true, standalone: true })).toBe('hidden');
    expect(installMode({ ...base, iosSafari: true, standalone: true })).toBe('hidden');
  });
  it('iOS Safari without a prompt opens the how-to sheet', () => {
    expect(installMode({ ...base, iosSafari: true })).toBe('ios');
  });
  it('a dismissed prompt hides the button for 7 days, then it can show again', () => {
    expect(installMode({ ...base, hasPrompt: true, dismissedAt: NOW - 1000 })).toBe('hidden');
    expect(installMode({ ...base, hasPrompt: true, dismissedAt: NOW - INSTALL_HIDE_MS })).toBe('prompt');
  });
});

describe('isDismissedRecently (7-day boundary)', () => {
  it('null, garbage and the future are not "recent"', () => {
    expect(isDismissedRecently(null, NOW)).toBe(false);
    expect(isDismissedRecently(Number.NaN, NOW)).toBe(false);
    expect(isDismissedRecently(NOW + 1, NOW)).toBe(false);
  });
  it('just now and 1 ms before 7 days are recent; exactly 7 days is over', () => {
    expect(isDismissedRecently(NOW, NOW)).toBe(true);
    expect(isDismissedRecently(NOW - INSTALL_HIDE_MS + 1, NOW)).toBe(true);
    expect(isDismissedRecently(NOW - INSTALL_HIDE_MS, NOW)).toBe(false);
    expect(isDismissedRecently(NOW - INSTALL_HIDE_MS - 1, NOW)).toBe(false);
  });
});

describe('isIosSafari', () => {
  const safariPhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
  const chromePhone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/124.0 Mobile/15E148 Safari/604.1';
  const macSafari = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
  const android = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36';
  it('iPhone Safari yes; iOS Chrome and in-app views no', () => {
    expect(isIosSafari(safariPhone, 'iPhone', 5)).toBe(true);
    expect(isIosSafari(chromePhone, 'iPhone', 5)).toBe(false);
    expect(isIosSafari(`${safariPhone} KAKAOTALK 10.0`, 'iPhone', 5)).toBe(false);
  });
  it('iPadOS Safari (Mac platform + touch) yes; a real Mac and Android no', () => {
    expect(isIosSafari(macSafari, 'MacIntel', 5)).toBe(true);
    expect(isIosSafari(macSafari, 'MacIntel', 0)).toBe(false);
    expect(isIosSafari(macSafari, 'MacIntel', 1)).toBe(false);
    expect(isIosSafari(android, 'Linux armv8l', 5)).toBe(false);
  });
});

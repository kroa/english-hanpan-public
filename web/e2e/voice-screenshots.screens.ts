import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';
import { answer, choicesReady, openTalk, waitNext } from './talk';

/**
 * 따라 말하기 녹음 screenshots per grade (speak-practice-screens.md 10절 checklist): 말해 보기, 권한 안내 시트,
 * 녹음 중, 내 목소리 재생, 거부. Written to VOICE_SHOTS_DIR (default test-results/voice-shots).
 */
const dir = process.env.VOICE_SHOTS_DIR ?? new URL('../../test-results/voice-shots/', import.meta.url).pathname;

test.use({
  channel: 'chromium',
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
  permissions: ['microphone'],
});

async function toPractice(page: Page) {
  await openTalk(page);
  await page.getByTestId('talk-start').click();
  for (let i = 0; i < 3; i++) {
    await choicesReady(page, i);
    await answer(page, i);
    await waitNext(page, i);
  }
  await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '0');
  await waitForSettled(page.getByTestId('practice-line'));
}

for (const grade of ['1-2', '3-4', '5-6'] as const) {
  test(`voice screenshots ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    const shot = (name: string) =>
      page.screenshot({ path: `${dir}/voice-${name}-${grade}-${testInfo.project.name}.png`, animations: 'disabled' });
    await setFixedTime(page, NOON);
    await fakeSpeech(page);
    await seed(page, { [PROFILE_KEY]: profileJson(grade) });
    // Keep my voice "playing" for the screenshot (the fake device clip is short).
    await page.addInitScript(() => {
      const play = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'play')?.value as (this: HTMLMediaElement) => Promise<void>;
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        const w = window as unknown as { __holdMine?: boolean };
        if (w.__holdMine) return Promise.resolve();
        return play.call(this);
      };
    });

    await toPractice(page);
    await shot('1-idle');

    await page.getByTestId('voice-record').click();
    await waitForSettled(page.getByTestId('voice-guide'));
    await shot('2-guide');

    await page.getByTestId('voice-guide-yes').click();
    await expect(page.getByTestId('voice-area')).toHaveAttribute('data-state', 'recording');
    await page.waitForTimeout(400);
    await shot('3-recording');

    await page.evaluate(() => {
      (window as unknown as { __holdMine?: boolean }).__holdMine = true;
    });
    await page.waitForTimeout(500);
    await page.getByTestId('voice-stop').click();
    await expect(page.getByTestId('voice-area')).toHaveAttribute('data-state', 'playingMine');
    await page.waitForTimeout(300);
    await shot('4-my-voice');

  });
}

for (const grade of ['1-2', '3-4', '5-6'] as const) {
  test(`voice screenshots denied ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    await setFixedTime(page, NOON);
    await fakeSpeech(page);
    await seed(page, { [PROFILE_KEY]: profileJson(grade) });
    await page.addInitScript(() => {
      navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError'));
    });
    await toPractice(page);
    await page.getByTestId('voice-record').click();
    await page.getByTestId('voice-guide-yes').click();
    await expect(page.getByTestId('voice-fallback')).toBeVisible();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${dir}/voice-5-denied-${grade}-${testInfo.project.name}.png`, animations: 'disabled' });
  });
}

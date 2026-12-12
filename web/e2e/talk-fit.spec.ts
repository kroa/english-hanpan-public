import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';
import { answer, choicesReady, expectFits, openTalk, practise, talk, waitNext } from './talk';

/**
 * 실기기 피드백: 주소창·하단 내비게이션을 뺀 실제 보이는 높이에서도 회화 선택지와 따라 말하기 주요 버튼이
 * 스크롤 없이 첫 화면에 보여야 한다. 크기마다 이 파일 안에서 뷰포트를 바꾼다 (tablet-landscape 프로젝트).
 */

test.use({
  channel: 'chromium',
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
  permissions: ['microphone'],
});

const SIZES = [
  { width: 390, height: 844 }, // phone
  { width: 600, height: 850 }, // Lenovo Tab M10 HD, address bar subtracted
  { width: 600, height: 960 }, // Lenovo Tab M10 HD
  { width: 800, height: 1150 }, // portrait 800x1280 minus address bar
  { width: 820, height: 1180 },
  { width: 1280, height: 720 }, // landscape with address bar
  { width: 1333, height: 700 }, // Lenovo Xiaoxin Pad 2022 sideways, bars subtracted
  { width: 800, height: 1230 }, // Lenovo Xiaoxin Pad 2022 upright, bars subtracted
  { width: 960, height: 540 }, // Lenovo Tab M10 HD sideways, bars subtracted
  { width: 960, height: 500 },
  // portrait tablet, visible height with browser bars (real-device feedback)
  { width: 600, height: 880 },
  { width: 600, height: 940 },
  { width: 640, height: 900 },
  { width: 720, height: 1000 },
  { width: 800, height: 1000 },
  { width: 800, height: 1050 },
  { width: 800, height: 1100 },
] as const;

const GRADES = ['1-2', '3-4'] as const;

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function settle(page: Page): Promise<void> {
  await page.waitForTimeout(700);
}

for (const grade of GRADES) {
  for (const size of SIZES) {
    test(`${grade} ${size.width}x${size.height}: 대화 턴 선택지와 따라 말하기가 스크롤 없이 보인다`, async ({ page }, info) => {
      await page.setViewportSize(size);
      await seed(page, { [PROFILE_KEY]: profileJson(grade) });
      await openTalk(page);
      await page.getByTestId('talk-start').click();

      for (let i = 0; i < 3; i++) {
        await choicesReady(page, i);
        await expectFits(
          page,
          [page.getByTestId('mongle-bubble'), page.getByTestId('talk-choice'), page.getByTestId('listen-again'), page.getByTestId('talk-mascot')],
          `turn ${i}`,
        );
        if (i === 0 && grade === '3-4' && size.width === 600 && size.height === 850) {
          await page.screenshot({ path: `${process.env.FIT_SHOT_DIR ?? 'test-results'}/talk-turn-600x850.png` });
        }
        await answer(page, i);
        // the answer slot shows "my answer" and Mongle's reply: still inside the screen
        await settle(page);
        await expectFits(page, [page.getByTestId('talk-choice'), page.getByTestId('answer-slot')], `turn ${i} after answer`);
        await waitNext(page, i);
      }

      await expect(talk(page)).toHaveAttribute('data-phase', 'practice');
      const practiceItems = () => [
        page.getByTestId('practice-line'),
        page.getByTestId('speaker-button'),
        page.getByTestId('voice-record'),
        page.getByTestId('practice-done'),
        page.getByTestId('practice-skip'),
      ];
      await expect(page.getByTestId('voice-area')).toHaveAttribute('data-state', 'idle');
      await settle(page);
      await expectFits(page, practiceItems(), 'practice idle');

      await page.getByTestId('voice-record').click();
      await page.getByTestId('voice-guide-yes').click();
      await expect(page.getByTestId('voice-area')).toHaveAttribute('data-state', 'recording');
      await settle(page);
      await expectFits(
        page,
        [page.getByTestId('practice-line'), page.getByTestId('voice-recording'), page.getByTestId('voice-stop'), page.getByTestId('practice-done'), page.getByTestId('practice-skip')],
        'practice recording',
      );

      await page.waitForTimeout(600);
      await page.getByTestId('voice-stop').click();
      await expect(page.getByTestId('voice-area')).toHaveAttribute('data-state', /recorded|playingMine/, { timeout: 5000 });
      await settle(page);
      await expectFits(page, [page.getByTestId('practice-line'), page.getByTestId('practice-done'), page.getByTestId('practice-skip')], 'practice recorded');

      // finish: the end screen (stars + both buttons) also fits
      await practise(page, ['skip', 'skip', 'skip']);
      await page.getByTestId('talk-result').click(); // tap = final state at once
      await waitForSettled(page.locator('.result-bar'));
      if (size.width >= 800 && size.height > size.width) {
        // portrait tablet: the whole end screen needs no scroll
        await expectFits(page, [page.getByTestId('talk-stars'), page.getByTestId('talk-again'), page.getByTestId('talk-home')], 'result');
      } else {
        // phones and sideways: the word list may scroll, but the two buttons stay on the first screen
        for (const id of ['talk-again', 'talk-home']) {
          const box = await page.getByTestId(id).boundingBox();
          expect(box, `result ${id} box`).not.toBeNull();
          expect((box?.y ?? 0) + (box?.height ?? 0), `result ${id} bottom`).toBeLessThanOrEqual(size.height + 0.5);
        }
      }
      expect(info.title).toBeTruthy();
    });
  }
}

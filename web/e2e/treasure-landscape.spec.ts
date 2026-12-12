import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, tapToday, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/** Tablet held sideways (1280×800, T100): the celebration, the box dialog and its opening fit and pass axe (T112). */
const progress = JSON.stringify({ v: 1, stars: 40, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, stickers: {} });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function perfect(page: Page): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson('3-4'), [progressKey]: progress });
  await page.goto('/home');
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep', waitResult: false });
}

test('1280×800: the celebration, two boxes and the opened card fit; touch targets and axe are clean', async ({ page }) => {
  await perfect(page);
  const celebration = page.getByTestId('perfect-celebration');
  await expect(celebration).toBeVisible();
  await celebration.click();
  // new stickers come first in this seed (nothing owned): close that show, then the boxes
  const reward = page.getByTestId('sticker-reward');
  await expect(reward).toBeVisible({ timeout: 8000 });
  await page.keyboard.press('Escape');
  const dialog = page.getByTestId('box-dialog');
  await expect(dialog).toBeVisible({ timeout: 8000 });
  await waitForSettled(page.getByTestId('box-open'));
  await waitForSettled(page.getByTestId('box-later'));
  const card = await page.getByRole('dialog').boundingBox();
  expect((card?.y ?? -1) >= 0 && (card?.y ?? 0) + (card?.height ?? 0) <= 800).toBe(true);
  await expectTouchTargets(page);
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('box-open').click();
  await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 3000 });
  await waitForSettled(page.getByTestId('box-ok'));
  await waitForSettled(page.getByTestId('box-sticker'));
  await expectNoSeriousA11yViolations(page);
});

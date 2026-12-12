import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, profileJsonV1, progressKey, waitForSettled } from './game';

/**
 * T87 screenshots (grade-screens.md 6절 검수): setup with six buttons, home with the chip, the grade sheet, the one-time
 * question and the sticker book, at the project size and at 1280×800. Written to GRADE_SHOTS_DIR (default docs/design/screens-t87).
 * Every shot is taken after the entrance has finished.
 */
const dir = process.env.GRADE_SHOTS_DIR ?? new URL('../../docs/design/screens-t87/', import.meta.url).pathname;
const PROGRESS = JSON.stringify({ v: 1, stars: 42, attendance: { lastDay: '2026-11-21', streak: 4, best: 6 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-20', 'pack-animals': '2026-11-20' } });

async function shot(page: Page, name: string, size: string): Promise<void> {
  await page.screenshot({ path: `${dir}/${name}-${size}.png`, animations: 'disabled' });
}

for (const size of ['project', '1280x800'] as const) {
  test(`grade screenshots ${size}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    const label = size === 'project' ? testInfo.project.name : size;
    if (size === '1280x800') await page.setViewportSize({ width: 1280, height: 800 });
    await setFixedTime(page, NOON);
    await fakeSpeech(page);

    // setup: nothing chosen, then 4학년 chosen
    await page.goto('/');
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    await waitForEntrance(page);
    await shot(page, 'setup-empty', label);
    await page.getByLabel('별명').fill('콩이');
    await page.getByRole('radio', { name: '4학년' }).click();
    await waitForSettled(page.getByRole('radio', { name: '4학년' }));
    await shot(page, 'setup-4', label);

    // home (3학년 set up by the older app: the question shows over the chip)
    await page.evaluate(
      ([k, v, pk, pv]) => {
        localStorage.clear();
        localStorage.setItem(k, v);
        localStorage.setItem(pk, pv);
      },
      [PROFILE_KEY, profileJsonV1('3-4', '여덟글자별명이'), progressKey, PROGRESS] as const,
    );
    await page.goto('/home');
    await waitForEntrance(page);
    const confirm = page.getByTestId('grade-confirm');
    await expect(confirm).toBeVisible({ timeout: 5000 });
    await waitForSettled(confirm);
    await shot(page, 'confirm-4', label);
    await page.getByRole('button', { name: '바꿀래요' }).click();
    await expect(page.getByTestId('grade-sheet')).toBeVisible();
    await waitForSettled(page.getByTestId('grade-sheet'));
    await shot(page, 'sheet-4', label);
    await page.getByRole('radio', { name: '2학년' }).click();
    await waitForSettled(page.getByRole('radio', { name: '2학년' }));
    await shot(page, 'sheet-pick-2', label);
    await page.getByRole('button', { name: '그만두기', exact: true }).click();
    await expect(page.getByTestId('grade-sheet')).toHaveCount(0);
    await waitForEntrance(page);
    await shot(page, 'home-4', label);

    // 5~6학년 home and sheet (polite wording)
    await page.evaluate(([k, v]) => { localStorage.setItem(k, v); }, [PROFILE_KEY, profileJson(6, '별')] as const);
    await page.reload();
    await waitForEntrance(page);
    await shot(page, 'home-6', label);
    await page.getByTestId('grade-chip').click();
    await waitForSettled(page.getByTestId('grade-sheet'));
    await shot(page, 'sheet-6', label);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('grade-sheet')).toHaveCount(0);

    // 1학년 home
    await page.evaluate(([k, v]) => { localStorage.setItem(k, v); }, [PROFILE_KEY, profileJson(1, '별')] as const);
    await page.reload();
    await waitForEntrance(page);
    await shot(page, 'home-1', label);

    // sticker book of a 4학년 who earned a grade 1 sticker
    await page.evaluate(([k, v]) => { localStorage.setItem(k, v); }, [PROFILE_KEY, profileJson(4)] as const);
    await page.goto('/stickers');
    await expect(page.getByTestId('sticker-cell').first()).toBeVisible();
    await waitForEntrance(page);
    await waitForSettled(page.getByTestId('sticker-grid'));
    await shot(page, 'book-4', label);
  });
}

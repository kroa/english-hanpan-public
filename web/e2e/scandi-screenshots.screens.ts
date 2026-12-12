import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PARENT_KEY, PROFILE_KEY, fakeSpeech, parentJson, profileJson, progressKey, startRound, wrongCard, answerCard, listen, closeStickerReward, tapDigits, tapToday, PIN, waitForSettled } from './game';

/** T180~T182 screenshots (scandi-elementary.md): home, game, result, room and parent corner for grades 1, 3 and 5. */
const dir = process.env.SCANDI_SHOTS_DIR ?? new URL('../../docs/design/screens-scandi/', import.meta.url).pathname;
const PROGRESS = JSON.stringify({ v: 1, stars: 42, attendance: { lastDay: '2026-11-22', streak: 4, best: 6 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-20' } });

async function shot(page: Page, name: string, label: string): Promise<void> {
  await page.screenshot({ path: `${dir}/${name}-${label}.png`, animations: 'disabled' });
}

for (const grade of [1, 3, 5] as const) {
  test(`scandi screens grade ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    const label = `g${grade}-${testInfo.project.name}`;
    await setFixedTime(page, NOON);
    await fakeSpeech(page);
    const parent = await parentJson();
    await page.addInitScript(
      ([a, b, c, d, e, f]) => {
        localStorage.setItem(a, b);
        localStorage.setItem(c, d);
        localStorage.setItem(e, f);
      },
      [PROFILE_KEY, profileJson(grade, '콩이'), progressKey, PROGRESS, PARENT_KEY, parent] as const,
    );
    await page.goto('/home');
    await waitForEntrance(page);
    await shot(page, 'home', label);

    await tapToday(page);
    await startRound(page);
    await waitForEntrance(page);
    await shot(page, 'game', label);
    await (await wrongCard(page)).click();
    await waitForSettled(page.getByTestId('choice').first());
    await shot(page, 'game-wrong', label);
    await (await answerCard(page)).click();
    await waitForSettled(page.getByTestId('choice').first());
    await shot(page, 'game-right', label);
    for (let i = 0; i < 12 && (await page.getByTestId('result-screen').count()) === 0; i++) {
      await expect(listen(page)).toHaveAttribute('data-phase', 'asking', { timeout: 8000 }).catch(() => undefined);
      if ((await page.getByTestId('result-screen').count()) > 0) break;
      await (await answerCard(page)).click().catch(() => undefined);
      await page.waitForTimeout(400);
    }
    await expect(page.getByTestId('result-screen')).toBeVisible({ timeout: 10000 });
    await closeStickerReward(page);
    await waitForSettled(page.getByTestId('result-screen'));
    await shot(page, 'result', label);

    await page.goto('/home');
    await page.getByTestId('room-entry').click();
    await waitForSettled(page.getByTestId('room-box'));
    await shot(page, 'room', label);

    await page.goto('/parent');
    await tapDigits(page, PIN);
    await page.getByRole('button', { name: '확인' }).click();
    await expect(page.locator('main, [data-testid]').first()).toBeVisible();
    await waitForEntrance(page);
    await shot(page, 'parent', label);
  });
}

for (const grade of [1, 5] as const) {
  test(`scandi extra screens grade ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    const label = `g${grade}-${testInfo.project.name}`;
    await setFixedTime(page, NOON);
    await fakeSpeech(page);
    const parent = await parentJson();
    const progress = JSON.stringify({ ...JSON.parse(PROGRESS), treasure: { day: '2026-11-22', boxes: 1, pending: 1 } });
    await page.addInitScript(
      ([a, b, c, d, e, f]) => {
        localStorage.setItem(a, b);
        localStorage.setItem(c, d);
        localStorage.setItem(e, f);
      },
      [PROFILE_KEY, profileJson(grade, '콩이'), progressKey, progress, PARENT_KEY, parent] as const,
    );
    await page.goto('/home');
    await waitForEntrance(page);
    const shelf = page.getByTestId('box-shelf');
    await shelf.scrollIntoViewIfNeeded();
    await page.screenshot({ path: `${dir}/treasure-shelf-${label}.png`, animations: 'disabled' });
    await page.getByTestId('sticker-book-button').click();
    await waitForEntrance(page);
    await shot(page, 'stickers', label);
    await page.goBack();
    await waitForEntrance(page);
    await page.getByRole('button', { name: /몽글 (옷장|스타일)/ }).click();
    await waitForEntrance(page);
    await shot(page, 'closet', label);
    await page.goBack();
    await waitForEntrance(page);
    await page.getByTestId('room-entry').click();
    await waitForSettled(page.getByTestId('room-box'));
    await page.getByRole('button', { name: '방 꾸미기' }).click();
    await page.waitForTimeout(600);
    await shot(page, 'room-edit', label);
    await page.goto('/parent');
    await tapDigits(page, PIN);
    await page.getByRole('button', { name: '확인' }).click();
    await waitForEntrance(page);
    await page.screenshot({ path: `${dir}/parent-full-${label}.png`, fullPage: true, animations: 'disabled' });
  });
}

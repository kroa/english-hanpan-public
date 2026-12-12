import { mkdirSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, tapToday, waitForSettled } from './game';

/**
 * Sticker screenshots (sticker-screens.md 7절 검수): per grade, the reward overlay at its end, the book, the big view and
 * the home button, at the project size and at 1280×800. Written to STICKER_SHOTS_DIR (default test-results/sticker-shots).
 */
const dir = process.env.STICKER_SHOTS_DIR ?? new URL('../../test-results/sticker-shots/', import.meta.url).pathname;
const BASIC_IDS = (JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as { stickers: { id: string; set: string; order: number }[] }).stickers
  .filter((d) => d.set === 'basic')
  .sort((a, b) => a.order - b.order)
  .map((d) => d.id);
const PACK = { '1-2': 'pack-animals', '3-4': 'pack-food', '5-6': 'pack-places' } as const;
type Band = keyof typeof PACK;

const progress = (_band: Band, stickers: Record<string, string>, unseen: string[], stars = 12) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 2, best: 2 }, words: {}, days: {}, stickers, unseen });

/** The show is over: phase done, and the pop-ins, name and buttons have stopped moving (infinite breathing excepted). */
async function waitRewardEnd(page: Page): Promise<void> {
  await expect(page.getByTestId('sticker-reward')).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
  for (const id of ['sticker-reward-name', 'sticker-reward-book', 'sticker-reward-close']) await waitForSettled(page.getByTestId(id));
  const items = page.getByTestId('sticker-reward-item');
  for (let i = 0; i < (await items.count()); i++) await waitForSettled(items.nth(i));
  await waitForSettled(page.locator('.sticker-reward-mascot'));
  await expect(page.getByTestId('sticker-confetti')).toHaveCount(0, { timeout: 5000 }).catch(() => undefined);
}

async function shot(page: Page, name: string, band: Band, size: string): Promise<void> {
  await page.screenshot({ path: `${dir}/${name}-${band}-${size}.png`, animations: 'disabled' });
}

for (const band of ['1-2', '3-4', '5-6'] as const) {
  for (const size of ['project', '1280x800'] as const) {
    test(`sticker screenshots ${band} ${size}`, async ({ page }, testInfo) => {
      mkdirSync(dir, { recursive: true });
      const label = size === 'project' ? testInfo.project.name : size;
      if (size === '1280x800') await page.setViewportSize({ width: 1280, height: 800 });
      await fakeSpeech(page);
      await setFixedTime(page, NOON);
      // owns the start, pack and perfect stickers: an all-right round today earns 연속 3일 only (one sticker)
      await seed(page, {
        [PROFILE_KEY]: profileJson(band),
        [progressKey]: progress(band, { 'first-game': '2026-11-20', [PACK[band]]: '2026-11-20', perfect: '2026-11-21' }, [], 5),
      });
      await page.goto('/home');
      await tapToday(page);
      await startRound(page);
      const count = await page.locator('[data-dot]').count();
      await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep' });
      await waitRewardEnd(page);
      await shot(page, 'reward-one', band, label);

      await page.getByTestId('sticker-reward-book').click();
      await expect(page.getByTestId('sticker-book')).toBeVisible();
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('sticker-grid'));
      await shot(page, 'book', band, label);

      await page.locator('[data-testid="sticker-cell"][data-id="streak-3"]').click();
      await waitForSettled(page.getByTestId('sticker-detail'));
      await shot(page, 'detail-owned', band, label);
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('sticker-detail')).toHaveCount(0);
      await page.locator('[data-testid="sticker-cell"][data-id="stars-100"]').click();
      await waitForSettled(page.getByTestId('sticker-detail'));
      await shot(page, 'detail-empty', band, label);
      await page.keyboard.press('Escape');

      // home with a "새" dot: give two more unseen stickers
      await page.evaluate(
        ([k]) => {
          const p = JSON.parse(localStorage.getItem(k) ?? '{}') as { stickers: Record<string, string>; unseen: string[] };
          p.stickers['stars-10'] = '2026-11-22';
          p.unseen = ['stars-10'];
          localStorage.setItem(k, JSON.stringify(p));
        },
        [progressKey] as const,
      );
      await page.goto('/home');
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('sticker-book-button'));
      await shot(page, 'home-dot', band, label);
    });

    test(`sticker screenshots two ${band} ${size}`, async ({ page }, testInfo) => {
      mkdirSync(dir, { recursive: true });
      const label = size === 'project' ? testInfo.project.name : size;
      if (size === '1280x800') await page.setViewportSize({ width: 1280, height: 800 });
      await fakeSpeech(page);
      await setFixedTime(page, NOON);
      // first-game and the pack owned, 9 stars, streak 2 through yesterday: 연속 3일 + 별 10 + 만점 = 3; own 만점 too so two remain
      await seed(page, {
        [PROFILE_KEY]: profileJson(band),
        [progressKey]: progress(band, { 'first-game': '2026-11-20', [PACK[band]]: '2026-11-20', perfect: '2026-11-21' }, [], 9),
      });
      await page.goto('/home');
      await tapToday(page);
      await startRound(page);
      const count = await page.locator('[data-dot]').count();
      await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep' });
      await waitRewardEnd(page);
      await expect(page.getByTestId('sticker-reward-item')).toHaveCount(2);
      await shot(page, 'reward-two', band, label);
      // tap one: its name appears under the navy box (the chosen state)
      await page.getByTestId('sticker-reward-item').first().locator('button').click();
      await expect(page.getByTestId('sticker-reward-picked')).toBeVisible();
      await waitForSettled(page.getByTestId('sticker-reward-picked'));
      await waitForSettled(page.getByTestId('sticker-reward-item').first());
      await shot(page, 'reward-two-picked', band, label);
    });

    test(`sticker screenshots many ${band} ${size}`, async ({ page }, testInfo) => {
      mkdirSync(dir, { recursive: true });
      const label = size === 'project' ? testInfo.project.name : size;
      if (size === '1280x800') await page.setViewportSize({ width: 1280, height: 800 });
      await fakeSpeech(page);
      await setFixedTime(page, NOON);
      // 9 stars, streak 2 through yesterday, nothing owned: start + 연속 3일 + 별 10 + 만점 + 팩 = 5 at once
      await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progress(band, {}, [], 9) });
      await page.goto('/home');
      await tapToday(page);
      await startRound(page);
      const count = await page.locator('[data-dot]').count();
      await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep' });
      await waitRewardEnd(page);
      await shot(page, 'reward-many', band, label);
      await page.keyboard.press('Escape');

      // all stickers
      const all = Object.fromEntries(
        BASIC_IDS.map((id) => [id, '2026-11-22']),
      );
      await page.evaluate(([k, v]) => { localStorage.setItem(k, v); }, [progressKey, progress(band, all, [], 120)] as const);
      await page.goto('/stickers');
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('sticker-grid'));
      await shot(page, 'book-all', band, label);
    });
  }
}

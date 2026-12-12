import { mkdirSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, tapToday, waitForSettled } from './game';

/**
 * Screenshots for the design review of T112 (result rewards, treasure box) and T114 (puppy mascot): per grade group, at the
 * project size and at 1280x800, taken after the show has settled. T112_SHOTS_DIR / T114_SHOTS_DIR pick the folders
 * (default docs/design/screens-t112 and screens-t114).
 */
const dir112 = process.env.T112_SHOTS_DIR ?? new URL('../../docs/design/screens-t112/', import.meta.url).pathname;
const dir114 = process.env.T114_SHOTS_DIR ?? new URL('../../docs/design/screens-t114/', import.meta.url).pathname;
const stickers = (JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as { stickers: { id: string; set: string; order: number }[] }).stickers;
const BASIC = stickers.filter((d) => d.set === 'basic').map((d) => d.id);
const TREASURE = stickers.filter((d) => d.set === 'treasure').sort((a, b) => a.order - b.order).map((d) => d.id);
const owning = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, '2026-11-20']));
type Band = '1-2' | '3-4' | '5-6';

const progressJson = (opts: { stickers: Record<string, string>; playedToday?: boolean; treasure?: { boxes: number; pending: number } }) =>
  JSON.stringify({
    v: 1,
    stars: 40,
    attendance: { lastDay: '2026-11-22', streak: 1, best: 1 },
    words: {},
    days: opts.playedToday ? { '2026-11-22': { plays: 1, stars: 3, correct: 8, total: 10 } } : {},
    stickers: opts.stickers,
    ...(opts.treasure ? { treasure: { day: '2026-11-22', ...opts.treasure } } : {}),
  });

async function shot(page: Page, dir: string, name: string, band: Band, size: string): Promise<void> {
  await page.screenshot({ path: `${dir}/${name}-${band}-${size}.png`, animations: 'disabled' });
}

async function start(page: Page, band: Band, p: Parameters<typeof progressJson>[0], size: string): Promise<void> {
  if (size === '1280x800') await page.setViewportSize({ width: 1280, height: 800 });
  await fakeSpeech(page);
  await setFixedTime(page, NOON);
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(p) });
  await page.goto('/home');
  await waitForEntrance(page);
}

/** A whole perfect round; stops at the first thing that appears after the last answer. */
async function perfectRound(page: Page): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep', waitResult: false });
}

for (const band of ['1-2', '3-4', '5-6'] as const) {
  for (const size of ['project', '1280x800'] as const) {
    test(`t112 rewards ${band} ${size}`, async ({ page }, testInfo) => {
      mkdirSync(dir112, { recursive: true });
      const label = size === 'project' ? testInfo.project.name : size;
      // hold the celebration's 1400ms show timer so the settled picture can be taken
      await page.addInitScript(() => {
        const real = window.setTimeout.bind(window);
        window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => real(fn, ms === 1400 ? 5000 : ms, ...args)) as typeof window.setTimeout;
      });
      await start(page, band, { stickers: owning(BASIC), treasure: { boxes: 0, pending: 0 } }, size);
      await perfectRound(page);
      await expect(page.getByTestId('perfect-celebration')).toBeVisible();
      await waitForSettled(page.locator('.perfect-star'));
      await waitForSettled(page.locator('.perfect-title'));
      await shot(page, dir112, 'perfect', band, label);
      await page.getByTestId('perfect-celebration').click();

      // two boxes (first round of the day, perfect)
      await expect(page.getByTestId('box-dialog')).toBeVisible({ timeout: 8000 });
      await waitForSettled(page.getByTestId('box-open'));
      await waitForSettled(page.getByTestId('box-later'));
      await shot(page, dir112, 'box-two', band, label);
      await page.getByTestId('box-open').click();
      await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 3000 });
      await waitForSettled(page.getByTestId('box-ok'));
      await waitForSettled(page.getByTestId('box-sticker'));
      await shot(page, dir112, 'box-opened', band, label);
      await page.getByTestId('box-ok').click();
      await expect(page.getByTestId('box-open')).toBeVisible();
      await waitForSettled(page.getByTestId('box-open'));
      await shot(page, dir112, 'box-second', band, label);
      await page.getByTestId('box-later').click();

      // the owned-sticker line, then the shelf on home and the treasure tab
      await expect(page.getByTestId('owned-sticker-line')).toBeVisible();
      await waitForSettled(page.getByTestId('owned-sticker-line'));
      await waitForSettled(page.getByTestId('known-words'));
      await shot(page, dir112, 'result-owned', band, label);
      await page.goto('/home');
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('box-shelf'));
      await shot(page, dir112, 'home-shelf', band, label);
      await page.goto('/stickers');
      await page.getByTestId('book-tab-treasure').click();
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('sticker-grid'));
      await shot(page, dir112, 'book-treasure', band, label);
    });

    test(`t112 praise and puppy ${band} ${size}`, async ({ page }, testInfo) => {
      mkdirSync(dir112, { recursive: true });
      mkdirSync(dir114, { recursive: true });
      const label = size === 'project' ? testInfo.project.name : size;
      await start(page, band, { stickers: owning([...BASIC, ...TREASURE.slice(0, 5)]), playedToday: true, treasure: { boxes: 0, pending: 1 } }, size);
      // the puppy on home (idle), then a single box and its opening
      await waitForSettled(page.getByTestId('box-shelf'));
      await shot(page, dir114, 'home', band, label);
      await page.getByTestId('box-shelf').click();
      await expect(page.getByTestId('box-open')).toBeVisible();
      await waitForSettled(page.getByTestId('box-open'));
      await shot(page, dir112, 'box-one', band, label);
      await shot(page, dir114, 'box-happy', band, label);
      await page.getByTestId('box-open').click();
      await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 3000 });
      await waitForSettled(page.getByTestId('box-ok'));
      await waitForSettled(page.getByTestId('box-sticker'));
      await shot(page, dir112, 'box-opened-one', band, label);
    });
  }
}

test('t114 setup, limit and showcase faces', async ({ page }, testInfo) => {
  mkdirSync(dir114, { recursive: true });
  await fakeSpeech(page);
  await setFixedTime(page, NOON);
  await page.goto('/');
  await waitForEntrance(page);
  await shot(page, dir114, 'setup', '3-4', testInfo.project.name);
});

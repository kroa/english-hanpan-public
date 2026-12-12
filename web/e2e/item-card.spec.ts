import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, closeBoxDialog, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoSeriousA11yViolations } from './helpers';

/**
 * New decor items at the result (T121 D6, docs/design/decorate.md, ADR 0014 3절): one card after the sticker show and before
 * the box, "입어보기" / "방에 놓기" / "나중에". Clock fixed at NOON. Production build, 390×844 and 820×1180.
 */
type Band = '1-2' | '3-4' | '5-6';
const shots = process.env.CLOSET_SHOTS_DIR ?? '';

interface Stored {
  stars: number;
  items?: Record<string, string>;
  unseenItems?: string[];
  outfit?: Record<string, string>;
  room?: { bg?: string; furniture: (string | null)[] };
  roomGrid?: { bg?: string; cells?: Record<string, unknown> };
}
const progressJson = (stars: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...extra });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

/**
 * Plays a perfect round and stops at the result with nothing closed. `direct` opens the game URL without visiting home
 * first (a home visit would already grant what the stars allow, so only one step could be new in the round).
 */
async function finishRound(page: Page, band: Band, stars: number, extra: Record<string, unknown> = {}, direct = false): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(stars, extra) });
  if (direct) {
    await page.goto(`/play/listen/${{ '1-2': 'g2-food', '3-4': 'g4-town', '5-6': 'g6-nature' }[band]}`);
  } else {
    await page.goto('/home');
    await tapToday(page);
  }
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep' });
}

const result = (page: Page) => page.getByTestId('result-screen');
const card = (page: Page) => page.getByTestId('item-card');
const progress = (page: Page) => stored<Stored>(page, progressKey);

/** Closes the sticker show (Esc) so the card can come. */
async function passStickers(page: Page): Promise<void> {
  if (Number((await result(page).getAttribute('data-stickers')) ?? '0') > 0) {
    await expect(page.getByTestId('sticker-reward')).toBeVisible({ timeout: 6000 });
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sticker-reward')).toHaveCount(0);
  }
}

async function shot(page: Page, name: string, band: Band, testInfo: { project: { name: string } }): Promise<void> {
  if (shots === '') return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}-${band}-${testInfo.project.name}.png`, animations: 'disabled' });
}

test.describe('the card', () => {
  test('crossing 5 stars: the card comes after the stickers and before the box, and "입어보기" wears the ribbon in the closet', async ({ page }) => {
    const api = trackApi(page);
    await finishRound(page, '3-4', 3);
    await expect(result(page)).toHaveAttribute('data-items', '1');
    await passStickers(page);
    await expect(card(page)).toBeVisible({ timeout: 6000 });
    await expect(page.getByTestId('box-dialog')).toHaveCount(0); // the box waits for the card
    await expect(page.getByTestId('item-card-title')).toHaveText('새 아이템 1개를 받았어요!');
    await expect(page.getByTestId('item-card-names')).toHaveText('리본');
    await expect(page.getByTestId('item-card-place')).toHaveCount(0); // a wear item only
    await expect(page.getByTestId('item-card-wear')).toHaveText('입어 보기');
    // the ribbon thumbnail is centred in its tile (its own bounding box, not the slot crop)
    const off = await page.locator('[data-testid="item-card-item"][data-id="head-ribbon"] svg').evaluate((svg: SVGSVGElement) => {
      const b = svg.getBBox();
      const v = svg.viewBox.baseVal;
      return Math.max(Math.abs(b.x + b.width / 2 - (v.x + v.width / 2)), Math.abs(b.y + b.height / 2 - (v.y + v.height / 2)));
    });
    expect(off).toBeLessThan(1.5);
    expect((await progress(page))?.items).toEqual({ 'head-ribbon': '2026-11-22' }); // saved before the card opened
    expect((await progress(page))?.unseenItems).toEqual(['head-ribbon']);
    await page.getByTestId('item-card-wear').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await expect(page.locator('[data-testid="closet-tile"][data-id="head-ribbon"]')).toHaveAttribute('aria-pressed', 'true');
    expect((await progress(page))?.outfit).toEqual({ head: 'head-ribbon' });
    expect(api).toEqual([]);
  });

  test('a room item: "방에 놓기" sets the background and opens the room', async ({ page }) => {
    await finishRound(page, '3-4', 8, { items: { 'head-ribbon': '2026-11-20' } });
    await expect(result(page)).toHaveAttribute('data-items', '1');
    await passStickers(page);
    await expect(card(page)).toBeVisible({ timeout: 6000 });
    await expect(page.getByTestId('item-card-wear')).toHaveCount(0);
    await page.getByTestId('item-card-place').click();
    await expect(page.getByTestId('room')).toBeVisible();
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-sky');
    expect((await progress(page))?.roomGrid?.bg).toBe('bg-sky');
  });

  test('"나중에" keeps the items and the new dots, then the box still comes; the result buttons work', async ({ page }) => {
    await finishRound(page, '3-4', 3);
    await passStickers(page);
    await expect(card(page)).toBeVisible({ timeout: 6000 });
    await page.getByTestId('item-card-later').click();
    await expect(card(page)).toHaveCount(0);
    await expect(result(page)).toHaveAttribute('data-item-stage', 'closed');
    await closeBoxDialog(page);
    expect((await progress(page))?.items).toHaveProperty('head-ribbon');
    expect((await progress(page))?.outfit).toBeUndefined();
    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('closet-entry')).toHaveAttribute('data-new', 'true');
  });

  test('no card without a new item, and an item already owned is not shown again', async ({ page }) => {
    await finishRound(page, '3-4', 12, { items: { 'head-ribbon': '2026-11-20', 'bg-sky': '2026-11-20' } });
    await passStickers(page);
    await expect(result(page)).toHaveAttribute('data-items', '0');
    await expect(card(page)).toHaveCount(0);
  });

  test('two items at once make one combined card with both buttons', async ({ page }) => {
    await finishRound(page, '3-4', 8, {}, true); // a perfect round adds 2 here: 8 + 2 = 10 gives the ribbon (5) and the sky background (10)
    await expect(result(page)).toHaveAttribute('data-items', '2');
    await passStickers(page);
    await expect(card(page)).toBeVisible({ timeout: 6000 });
    await expect(card(page)).toHaveAttribute('data-count', '2');
    await expect(page.getByTestId('item-card-wear')).toBeVisible();
    await expect(page.getByTestId('item-card-place')).toBeVisible();
    await expect(page.getByTestId('item-card-names')).toHaveText('리본, 하늘색 줄무늬');
  });

  for (const band of ['1-2', '3-4', '5-6'] as const) {
    test(`${band}: wording, axe, screenshot`, async ({ page }, testInfo) => {
      await finishRound(page, band, 8, {}, true);
      await passStickers(page);
      await expect(card(page)).toBeVisible({ timeout: 6000 });
      await waitForSettled(page.getByTestId('item-card-later'));
      const title = band === '1-2' ? '새 선물!' : band === '3-4' ? '새 아이템 2개를 받았어요!' : '새 아이템 2개';
      await expect(page.getByTestId('item-card-title')).toHaveText(title);
      if (band === '1-2') await expect(page.getByTestId('item-card-names')).toHaveCount(0);
      for (const b of await page.locator('[data-testid="item-card"] button').all()) {
        const box = await b.boundingBox();
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(55.5);
      }
      await expectNoSeriousA11yViolations(page);
      await shot(page, 'item-card', band, testInfo);
    });
  }
});

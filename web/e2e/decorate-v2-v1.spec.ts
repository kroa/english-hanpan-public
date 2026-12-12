import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Decorate v2 V1 — Treasure box decor items (docs/specs/decorate-v2.md 1절, ADR 0016 1절).
 * Covers V1-1, V1-3, V1-4, V1-6, V1-7, V1-10, V1-11, V1-12 across mobile (390×844) and tablet (820×1180).
 */
const DAY = '2026-11-22';
const stickersJson = JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as {
  stickers: { id: string; set: string; order: number }[];
};
const decorJson = JSON.parse(readFileSync(new URL('../src/data/decorItems.json', import.meta.url), 'utf8')) as {
  items: { id: string; kind: string; name: string; source: { by: string; order?: number } }[];
};
const BASIC = stickersJson.stickers.filter((d) => d.set === 'basic').map((d) => d.id);
const TREASURE = stickersJson.stickers.filter((d) => d.set === 'treasure').sort((a, b) => a.order - b.order).map((d) => d.id);
const BOX_ITEMS = decorJson.items
  .filter((d) => d.source.by === 'box')
  .sort((a, b) => (a.source.order ?? 0) - (b.source.order ?? 0));
const owning = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, '2026-11-20']));

interface Stored {
  stars: number;
  stickers?: Record<string, string>;
  items?: Record<string, string>;
  unseenItems?: string[];
  outfit?: Record<string, string>;
  room?: { bg?: string; furniture?: (string | null)[]; wall?: (string | null)[]; floor?: (string | null)[] };
  roomGrid?: { v: number; bg?: string; cells: Record<string, { zone: string; col: number; row: number }> };
  treasure?: { day: string; boxes: number; pending: number };
}
const progress = (page: Page) => stored<Stored>(page, progressKey);

const progressJson = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: 1,
    stars: 40,
    attendance: { lastDay: DAY, streak: 1, best: 1 },
    words: {},
    days: {},
    stickers: owning(BASIC),
    ...extra,
  });

async function seedHome(page: Page, extra: Record<string, unknown> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson('3-4'), [progressKey]: progressJson(extra) });
  await page.goto('/home');
}

async function playPerfectRound(page: Page): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep', waitResult: false });
  await expect(page.getByTestId('perfect-celebration')).toBeVisible();
  await page.getByTestId('perfect-celebration').click();
  await expect(page.getByTestId('box-dialog')).toBeVisible({ timeout: 8000 });
  await waitForSettled(page.getByTestId('box-open'));
}

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

test.describe('V1: treasure box decor alternation & item card', () => {
  test('V1-1 & V1-6 & V1-12: fresh profile gets sticker then "별 안경", "입어 보기" equips it in closet, no network', async ({ page }) => {
    test.setTimeout(60_000);
    const api = trackApi(page);
    await seedHome(page);
    await playPerfectRound(page);

    // 1st box: treasure sticker
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-sticker')).toHaveAttribute('data-id', TREASURE[0] ?? '', { timeout: 3000 });
    await page.getByTestId('box-ok').click();

    // 2nd box: box.order 1 ("별 안경", face-star) via reused NewItemCard
    await expect(page.getByTestId('box-open')).toBeVisible({ timeout: 3000 });
    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('item-card-item')).toHaveAttribute('data-id', BOX_ITEMS[0]?.id ?? '');
    await expect(page.getByTestId('item-card-names')).toHaveText(BOX_ITEMS[0]?.name ?? '');
    await expect(page.getByTestId('item-card-wear')).toHaveText('입어 보기');

    // V1-7: saved with unseenItems dot before clicking button
    expect((await progress(page))?.unseenItems).toContain(BOX_ITEMS[0]?.id);

    // V1-6: "입어 보기" goes to closet with item already worn
    await page.getByTestId('item-card-wear').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await expect(page.locator(`[data-testid="closet-tile"][data-id="${BOX_ITEMS[0]?.id ?? ''}"]`)).toHaveAttribute('aria-pressed', 'true');
    expect((await progress(page))?.outfit?.face).toBe(BOX_ITEMS[0]?.id);
    expect(api).toEqual([]);
  });

  test('V1-6 (room item): "방에 놓기" places a box room item in /room', async ({ page }) => {
    const stickers5 = owning([...BASIC, ...TREASURE.slice(0, 5)]);
    const items6 = owning(BOX_ITEMS.slice(0, 6).map((d) => d.id));
    await seedHome(page, {
      stickers: stickers5,
      items: items6,
      treasure: { day: DAY, boxes: 0, pending: 1 },
    });
    await page.getByTestId('box-shelf').click();
    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    const roomItem = BOX_ITEMS[6];
    expect(roomItem).toBeDefined();
    await expect(page.getByTestId('item-card-item')).toHaveAttribute('data-id', roomItem?.id ?? '');
    await expect(page.getByTestId('item-card-place')).toHaveText('방에 놓기');
    await page.getByTestId('item-card-place').click();
    await expect(page.getByTestId('room')).toBeVisible();
    await expect(page.locator(`[data-item="${roomItem?.id ?? ''}"]`)).toBeVisible();
    const savedGrid = (await progress(page))?.roomGrid;
    expect(savedGrid?.cells[roomItem?.id ?? '']).toBeDefined();
  });

  test('V1-7: box item shows home new-item dot, opening the closet slot clears both dot and unseenItems', async ({ page }) => {
    await seedHome(page, {
      stars: 0,
      stickers: owning(TREASURE.slice(0, 1)),
      treasure: { day: DAY, boxes: 0, pending: 1 },
    });
    await page.getByTestId('box-shelf').click();
    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    await page.getByTestId('item-card-later').click();
    await expect(page.getByTestId('item-card')).toHaveCount(0);

    // Home shows the new-item dot on the closet entry and keeps unseenItems in storage
    await expect(page.getByTestId('closet-entry-dot')).toBeVisible();
    expect((await progress(page))?.unseenItems).toContain(BOX_ITEMS[0]?.id);

    // Opening the closet opens the item's slot tab, shows the tile dot, and clears unseenItems
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await expect(page.locator(`[data-testid="closet-tile"][data-id="${BOX_ITEMS[0]?.id ?? ''}"] [data-testid="closet-new-dot"]`)).toBeVisible();
    expect((await progress(page))?.unseenItems ?? []).not.toContain(BOX_ITEMS[0]?.id);

    // Returning home and reopening the closet confirms the dots are gone
    await page.goBack();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('closet-entry-dot')).toHaveCount(0);
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await expect(page.getByTestId('closet-new-dot')).toHaveCount(0);
  });

  test('V1-3: existing user with 5 stickers (k=5 odd) gets box item first then sticker', async ({ page }) => {
    await seedHome(page, {
      stickers: owning([...BASIC, ...TREASURE.slice(0, 5)]),
      treasure: { day: DAY, boxes: 0, pending: 2 },
    });
    await page.getByTestId('box-shelf').click();
    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('item-card-item')).toHaveAttribute('data-id', BOX_ITEMS[0]?.id ?? '');
    await page.getByTestId('item-card-later').click();

    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-sticker')).toHaveAttribute('data-id', TREASURE[5] ?? '', { timeout: 3000 });
    await page.getByTestId('box-ok').click();
    await expect(page.getByTestId('box-dialog')).toHaveCount(0);
  });

  test('V1-4: when both 12 stickers and 11 box items are exhausted, shows praise only', async ({ page }) => {
    test.setTimeout(60_000);
    await seedHome(page, {
      stickers: owning([...BASIC, ...TREASURE]),
      items: owning(BOX_ITEMS.map((d) => d.id)),
    });
    await tapToday(page);
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep', waitResult: false });
    await expect(page.getByTestId('perfect-celebration')).toBeVisible();
    await page.getByTestId('perfect-celebration').click();
    await expect(page.getByTestId('box-dialog')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('box-open')).toHaveCount(0);
    await expect(page.getByTestId('box-sticker')).toHaveCount(0);
    await expect(page.getByTestId('item-card')).toHaveCount(0);
    await page.getByTestId('box-ok').click();
  });

  test('V1-11: completing all 12 treasure stickers unlocks the set decor item with a dot (no extra card)', async ({ page }) => {
    await seedHome(page, {
      stickers: owning([...BASIC, ...TREASURE.slice(0, 11)]),
      items: owning(BOX_ITEMS.map((d) => d.id)),
      treasure: { day: DAY, boxes: 0, pending: 1 },
    });
    await page.getByTestId('box-shelf').click();
    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-sticker')).toHaveAttribute('data-id', TREASURE[11] ?? '', { timeout: 3000 });
    await page.getByTestId('box-ok').click();
    await expect(page.getByTestId('box-dialog')).toHaveCount(0);
    const saved = await progress(page);
    expect(saved?.unseenItems?.length ?? 0).toBeGreaterThan(0);
  });
});

test.describe('V1-10: reduced motion, touch targets, layout, and axe on box item card', () => {
  test.use({ reducedMotion: 'reduce' });

  test('box item card has no confetti, 56px+ touch targets, no overflow, and 0 serious axe violations', async ({ page }) => {
    await seedHome(page, {
      stickers: owning([...BASIC, ...TREASURE.slice(0, 1)]),
      treasure: { day: DAY, boxes: 0, pending: 1 },
    });
    await page.getByTestId('box-shelf').click();
    await waitForSettled(page.getByTestId('box-open'));
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    await waitForSettled(page.getByTestId('item-card-wear'));
    await waitForSettled(page.getByTestId('item-card-later'));
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
  });
});

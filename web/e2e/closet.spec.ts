import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, progressKey, seed, stored, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Mongle closet (T121 D3·D4, docs/design/decorate.md 2절 3안): home entry with a new-item dot, wearing and taking off,
 * the next-gift line, grade wording. Clock fixed at NOON. Production build, 390×844 and 820×1180.
 */
type Band = '1-2' | '3-4' | '5-6';
const shots = process.env.CLOSET_SHOTS_DIR ?? '';

interface Stored {
  stars: number;
  items?: Record<string, string>;
  unseenItems?: string[];
  outfit?: Record<string, string>;
}
const progressJson = (stars: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...extra });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function open(page: Page, band: Band, stars: number, extra: Record<string, unknown> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(stars, extra) });
  await page.goto('/home');
}

const tile = (page: Page, id: string) => page.locator(`[data-testid="closet-tile"][data-id="${id}"]`);
const closet = (page: Page) => page.getByTestId('closet');
const progress = (page: Page) => stored<Stored>(page, progressKey);

async function enterCloset(page: Page): Promise<void> {
  await page.getByTestId('closet-entry').click();
  await expect(closet(page)).toBeVisible();
  await waitForSettled(page.getByTestId('closet-tile').last());
}

async function shot(page: Page, name: string, band: Band, testInfo: { project: { name: string } }): Promise<void> {
  if (shots === '') return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}-${band}-${testInfo.project.name}.png`, animations: 'disabled' });
}

test.describe('home entry and first grant', () => {
  test('stars already enough: the home visit grants the ribbon, shows the dot, and the closet opens on that tab', async ({ page }) => {
    const api = trackApi(page);
    await open(page, '3-4', 12);
    await expect(page.getByTestId('closet-entry')).toHaveAttribute('data-new', 'true');
    await expect(page.getByTestId('closet-entry-dot')).toBeVisible();
    expect((await progress(page))?.items).toEqual({ 'head-ribbon': '2026-11-22', 'bg-sky': '2026-11-22' });
    await enterCloset(page);
    await expect(page.getByTestId('closet-tab-head')).toHaveAttribute('aria-selected', 'true');
    await expect(tile(page, 'head-ribbon')).toHaveAttribute('data-owned', 'true');
    await expect(tile(page, 'head-ribbon')).toHaveAttribute('data-new', 'true');
    await expect(tile(page, 'head-straw')).toHaveAttribute('data-owned', 'false');
    // opening the tab cleared the "new" mark in storage; the home dot is gone after going back
    expect((await progress(page))?.unseenItems ?? []).not.toContain('head-ribbon');
    await page.getByTestId('closet-back').click();
    await expect(page.getByTestId('closet-entry')).toHaveAttribute('data-new', 'false'); // bg-sky is a room item: only the room card has its dot
    await expect(page.getByTestId('room-entry')).toHaveAttribute('data-new', 'true');
    expect(api).toEqual([]);
  });

  test('a fresh record has no items and no dot; the default look is unchanged', async ({ page }) => {
    await open(page, '3-4', 0);
    await expect(page.getByTestId('closet-entry')).toHaveAttribute('data-new', 'false');
    await expect(page.getByTestId('closet-entry-dot')).toHaveCount(0);
    await enterCloset(page);
    await expect(page.getByTestId('closet-tab-head')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('[data-testid="closet-tile"][data-owned="true"]')).toHaveCount(0);
    await expect(page.getByTestId('closet-clear')).toBeDisabled();
    await expect(page.getByTestId('closet-gift-left')).toHaveText('별 5개 더');
  });
});

test.describe('wearing', () => {
  test('tap puts it on (saved), tap again takes it off, the home mascot follows', async ({ page }) => {
    await open(page, '3-4', 12);
    await enterCloset(page);
    await tile(page, 'head-ribbon').click();
    await expect(tile(page, 'head-ribbon')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('[data-testid="closet-mascot"] .mascot-slot-head > *')).not.toHaveCount(0);
    expect((await progress(page))?.outfit).toEqual({ head: 'head-ribbon' });
    await expect(page.getByTestId('closet-clear')).toBeEnabled();

    await page.getByTestId('closet-back').click();
    await expect(page.locator('.home-mascot-fade .mascot-slot-head > *')).not.toHaveCount(0);
    await page.getByTestId('closet-entry').click();
    await waitForSettled(page.getByTestId('closet-tile').last());
    await tile(page, 'head-ribbon').click();
    await expect(tile(page, 'head-ribbon')).toHaveAttribute('aria-pressed', 'false');
    expect((await progress(page))?.outfit).toEqual({});
    await expect(page.locator('[data-testid="closet-mascot"] .mascot-slot-head > *')).toHaveCount(0);
  });

  test('a neck item hides the default scarf; the clear button takes everything off', async ({ page }) => {
    await open(page, '3-4', 70);
    await enterCloset(page);
    await page.getByTestId('closet-tab-face').click();
    await waitForSettled(page.getByTestId('closet-tile').last());
    await tile(page, 'face-round').click();
    await page.getByTestId('closet-tab-neck').click();
    await waitForSettled(page.getByTestId('closet-tile').last());
    await tile(page, 'neck-scarf').click();
    await expect(page.locator('[data-testid="closet-mascot"] .mascot--neck-worn')).toHaveCount(1);
    await expect(page.locator('[data-testid="closet-mascot"] .mascot-slot-neck > *')).not.toHaveCount(0);
    expect((await progress(page))?.outfit).toEqual({ face: 'face-round', neck: 'neck-scarf' });
    await page.getByTestId('closet-clear').click();
    await expect(page.locator('[data-testid="closet-mascot"] .mascot--neck-worn')).toHaveCount(0);
    expect((await progress(page))?.outfit).toEqual({});
  });

  test('an item that is not owned (or a stored id for one) is never drawn', async ({ page }) => {
    await open(page, '3-4', 0, { outfit: { head: 'head-space', neck: 'neck-cape' } });
    await enterCloset(page);
    await expect(page.locator('[data-testid="closet-mascot"] .mascot-slot-head > *')).toHaveCount(0);
    await expect(page.locator('[data-testid="closet-mascot"] .mascot--neck-worn')).toHaveCount(0);
    await tile(page, 'head-straw').click();
    await expect(page.getByTestId('closet-note')).toHaveText('별을 더 모으면 받아요');
    expect((await progress(page))?.outfit).toEqual({ head: 'head-space', neck: 'neck-cape' }); // untouched, still not worn
  });

  test('storage with broken decor fields still opens the closet', async ({ page }) => {
    await open(page, '3-4', 12, { items: 'x', outfit: [1], room: 5, unseenItems: { a: 1 } });
    await enterCloset(page);
    await expect(tile(page, 'head-ribbon')).toHaveAttribute('data-owned', 'true');
  });
});

test('the stage above the sheet has the same height in every grade band', async ({ page }) => {
  const heights: number[] = [];
  for (const band of ['1-2', '3-4', '5-6'] as const) {
    await open(page, band, 130);
    await enterCloset(page);
    heights.push(await page.locator('.closet-stage').evaluate((el) => Math.round(el.getBoundingClientRect().height)));
  }
  expect(new Set(heights).size, `stage heights ${heights.join(', ')}`).toBe(1);
});

test.describe('grade wording and checks', () => {
  for (const band of ['1-2', '3-4', '5-6'] as const) {
    test(`${band}: layout, wording, no horizontal scroll, touch targets, axe`, async ({ page }, testInfo) => {
      await open(page, band, 130, { stickers: {} });
      await enterCloset(page);
      await expect(page.getByTestId('closet')).toHaveAttribute('data-band', band);
      await expect(page.locator('h1')).toHaveText(band === '5-6' ? '몽글 스타일' : '몽글 옷장');
      const stars = page.getByTestId('closet-gift-stars');
      const meter = page.getByTestId('closet-gift-meter');
      if (band === '1-2') {
        await expect(meter).toBeVisible();
        await expect(stars).toHaveCount(0);
        await expect(page.getByTestId('closet-gift-left')).toHaveCount(0);
        await expect(page.locator('.closet-name')).toHaveCount(0);
        await expect(page.getByTestId('closet-count')).toHaveCount(0);
      } else {
        await expect(page.getByTestId('closet-gift-left')).toBeVisible();
        await expect(stars).toHaveCount(0);
        await expect(meter).toHaveCount(0);
        await expect(page.locator('.closet-name').first()).toBeVisible();
        await expect(page.getByTestId('closet-count')).toBeVisible();
      }
      await page.getByTestId('closet-tab-head').click();
      await waitForSettled(page.getByTestId('closet-tile').last());
      await tile(page, 'head-ribbon').click();
      await waitForSettled(page.getByTestId('closet-tile').last());
      await expectNoHorizontalScroll(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      await shot(page, 'closet', band, testInfo);
    });
  }

  test('3~4학년: all star gifts owned says it with a cheer', async ({ page }) => {
    await open(page, '3-4', 1100);
    await enterCloset(page);
    await expect(page.getByTestId('closet-gift')).toHaveText('대단해요! 모두 모았어요!');
  });

  test('all star gifts owned: the next-gift line says so', async ({ page }) => {
    await open(page, '5-6', 1200);
    await enterCloset(page);
    await expect(page.getByTestId('closet-gift')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('closet-gift')).toHaveText('모든 별 선물을 받았어요');
  });

  test('home entry: screenshot and axe with a dot', async ({ page }, testInfo) => {
    await open(page, '3-4', 12);
    await waitForSettled(page.getByTestId('closet-entry'));
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'home-entry', '3-4', testInfo);
  });
});

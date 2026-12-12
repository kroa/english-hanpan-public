import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Decorate v2 V3 — High star milestones 21..25 (450..1200 stars) & NextGiftLine 5-part bar (docs/specs/decorate-v2.md 3절).
 * Covers V3-1..V3-8 across 390×844 and 820×1180 viewports.
 */
const decorJson = JSON.parse(readFileSync(new URL('../src/data/decorItems.json', import.meta.url), 'utf8')) as {
  items: { id: string; kind: string; name: string; source: { by: string; step?: number } }[];
};

const STAR_ITEMS_1_20 = Object.fromEntries(
  decorJson.items
    .filter((d) => d.source.by === 'stars' && (d.source.step ?? 0) <= 20)
    .map((d) => [d.id, '2026-11-20']),
);

const ALL_STAR_ITEMS = Object.fromEntries(
  decorJson.items.filter((d) => d.source.by === 'stars').map((d) => [d.id, '2026-12-06']),
);

interface Stored {
  stars: number;
  items?: Record<string, string>;
  unseenItems?: string[];
  outfit?: Record<string, string>;
  room?: { bg?: string; furniture?: (string | null)[]; wall?: (string | null)[]; floor?: (string | null)[] };
}

const progress = (page: Page) => stored<Stored>(page, progressKey);

const progressJson = (stars: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: 1,
    stars,
    attendance: { lastDay: '2026-12-05', streak: 1, best: 1 },
    words: {},
    days: {},
    stickers: { 'first-game': '2026-12-01' },
    ...extra,
  });

async function seedHome(page: Page, band: '1-2' | '3-4' | '5-6', stars: number, extra: Record<string, unknown> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(stars, extra) });
  await page.goto('/home');
}

async function finishOneRound(page: Page, revealCount = 4): Promise<void> {
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  const choices = Array.from({ length: count }, (_, i) => (i < revealCount ? ('reveal' as const) : ('right' as const)));
  await playRound(page, choices, 0, { stickers: 'keep', waitResult: true });
  const ok = page.getByRole('button', { name: '계속하기' });
  await ok.waitFor({ state: 'visible', timeout: 5000 }).then(() => ok.click()).catch(() => {});
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(60_000);
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

test.describe('V3: high star milestones 21..25', () => {
  for (const [band, below] of [
    ['1-2', 449],
    ['3-4', 519],
    ['5-6', 599],
  ] as const) {
    test(`V3-1 (${band}): ${String(below)} has no crown, crossing ${String(below + 1)} unlocks it`, async ({ page }) => {
      await seedHome(page, band, below, { items: STAR_ITEMS_1_20 });
      expect((await progress(page))?.items?.['head-crown']).toBeUndefined();
      await tapToday(page);
      await finishOneRound(page, 4);
      await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 8000 });
      await expect(page.locator('[data-testid="item-card-item"][data-id="head-crown"]')).toBeVisible();
    });
  }

  test('V3-2: crossing two high steps in one round shows both items in one card', async ({ page }) => {
    await seedHome(page, '1-2', 449, { items: STAR_ITEMS_1_20 });
    await tapToday(page);
    await expect(page.getByTestId('start-round')).toBeVisible();
    // Raise stars to 549 and reload on /play so the store reads 549 without home syncDecor pre-granting step 21
    await page.evaluate(
      ([k, raw]) => {
        localStorage.setItem(k, raw);
      },
      [progressKey, progressJson(549, { items: STAR_ITEMS_1_20 })] as const,
    );
    await page.reload();
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    const choices = Array.from({ length: count }, (_, i) => (i < 2 ? ('reveal' as const) : ('right' as const)));
    await playRound(page, choices, 0, { stickers: 'keep', waitResult: true });
    const ok = page.getByRole('button', { name: '계속하기' });
    await ok.waitFor({ state: 'visible', timeout: 5000 }).then(() => ok.click()).catch(() => {});
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('[data-testid="item-card-item"][data-id="head-crown"]')).toBeVisible();
    await expect(page.locator('[data-testid="item-card-item"][data-id="furn-telescope"]')).toBeVisible();
  });

  test('V3-3a: step 20 continues to step 21 with 5-part ticked bar for 1-2', async ({ page }) => {
    await seedHome(page, '1-2', 370, { items: STAR_ITEMS_1_20 });
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await waitForSettled(page.getByTestId('closet-tile').last());
    await expect(page.getByTestId('closet-gift')).toHaveAttribute('data-done', 'false');
    await expect(page.getByTestId('closet-gift-meter')).toBeVisible();
    await expect(page.locator('.closet-gift-tick')).toHaveCount(4);
  });

  test('V3-3b: step 25 completion shows all-collected praise', async ({ page }) => {
    await seedHome(page, '1-2', 1000, { items: ALL_STAR_ITEMS });
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await waitForSettled(page.getByTestId('closet-tile').last());
    await expect(page.getByTestId('closet-gift')).toHaveAttribute('data-done', 'true');
    await expect(page.getByTestId('closet-gift')).toHaveText('모두 모았어요!');
  });

  test('V3-4: changing grade band never revokes earned items', async ({ page }) => {
    await seedHome(page, '1-2', 450, { items: { ...STAR_ITEMS_1_20, 'head-crown': '2026-12-06' } });
    await page.getByTestId('grade-chip').click();
    await page.getByRole('radio', { name: /5학년/ }).click();
    await page.getByTestId('grade-change').click();
    await expect(page.getByTestId('grade-chip')).toContainText('5학년');
    expect((await progress(page))?.items?.['head-crown']).toBe('2026-12-06');
  });

  test('V3-5 & V3-6: wear 4 slots simultaneously without hiding face & place 3 room items without spending stars', async ({ page }) => {
    const api = trackApi(page);
    await seedHome(page, '5-6', 1200, { items: ALL_STAR_ITEMS });
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await waitForSettled(page.getByTestId('closet-tile').last());

    await page.locator('[data-testid="closet-tile"][data-id="head-crown"]').click();
    await page.getByTestId('closet-tab-face').click();
    await page.locator('[data-testid="closet-tile"][data-id="face-round"]').click();
    await page.getByTestId('closet-tab-neck').click();
    await page.locator('[data-testid="closet-tile"][data-id="neck-scarf"]').click();
    await page.getByTestId('closet-tab-hand').click();
    await page.locator('[data-testid="closet-tile"][data-id="hand-trophy"]').click();

    for (const slot of ['head', 'face', 'neck', 'hand']) {
      await expect(page.locator(`[data-testid="closet-mascot"] .mascot-slot-${slot} > *`)).not.toHaveCount(0);
    }

    await page.getByTestId('closet-to-room').click();
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room'));

    await page.getByTestId('room-bg-button').click();
    await page.getByRole('button', { name: /오로라 하늘/ }).click();
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-aurora');

    await page.locator('[data-testid="room-cell"][data-zone="floor"]').first().click();
    await page.getByRole('button', { name: /별 보는 망원경/ }).click();

    await page.locator('[data-testid="room-cell"][data-zone="wall"]').first().click();
    await page.getByRole('button', { name: /별자리 그림/ }).click();

    expect((await progress(page))?.stars).toBe(1200);
    expect(api).toEqual([]);
  });

  test('V3-7: existing profile with 450+ stars gets retroactive grant and new-item dot on home entry', async ({ page }) => {
    await seedHome(page, '1-2', 450);
    await expect(page.getByTestId('closet-entry')).toHaveAttribute('data-new', 'true');
    await expect(page.getByTestId('closet-entry-dot')).toBeVisible();
    expect((await progress(page))?.items?.['head-crown']).toBe('2026-11-22');
  });

  test('V3-8: closet & room pass horizontal scroll, 56px touch targets, and axe a11y', async ({ page }) => {
    await seedHome(page, '1-2', 1000, { items: ALL_STAR_ITEMS });
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await waitForSettled(page.getByTestId('closet-tile').last());
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);

    await page.getByTestId('closet-to-room').click();
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room'));
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });
});

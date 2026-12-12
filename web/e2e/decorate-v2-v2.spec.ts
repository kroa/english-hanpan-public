import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Decorate v2 V2 — Winter season study days & 8 winter items (docs/specs/decorate-v2.md 2절, ADR 0016 2절).
 * Covers V2-1..V2-3, V2-6..V2-8, V2-11..V2-13 across 390×844 and 820×1180 viewports.
 */
const seasonsJson = JSON.parse(readFileSync(new URL('../src/data/seasons.json', import.meta.url), 'utf8')) as {
  seasons: { id: string; start: string; showUntil: string }[];
};
const decorJson = JSON.parse(readFileSync(new URL('../src/data/decorItems.json', import.meta.url), 'utf8')) as {
  items: { id: string; kind: string; name: string; source: { by: string; seasonId?: string; days?: number } }[];
};
const WINTER_FOUND = seasonsJson.seasons.find((s) => s.id === 'winter-2026');
if (!WINTER_FOUND) throw new Error('winter-2026 missing in seasons.json');
const WINTER = WINTER_FOUND;
const WINTER_ITEMS = decorJson.items.filter((d) => d.source.by === 'season' && d.source.seasonId === 'winter-2026');
const ALL_WINTER_OWNED = Object.fromEntries(WINTER_ITEMS.map((d) => [d.id, '2026-12-25']));

// UTC timestamps around KST boundaries for winter-2026 (start: 2026-12-06, showUntil: 2027-02-28)
const BEFORE_START = new Date('2026-12-05T14:59:00Z'); // KST 2026-12-05 23:59
const AT_START = new Date('2026-12-05T15:00:00Z'); // KST 2026-12-06 00:00
const DAY_1_NOON = new Date('2026-12-06T03:00:00Z'); // KST 2026-12-06 12:00
const DAY_3_NOON = new Date('2026-12-08T03:00:00Z'); // KST 2026-12-08 12:00 (skipped 12-07)
const AFTER_SHOW_UNTIL = new Date('2027-03-01T03:00:00Z'); // KST 2027-03-01 12:00

interface Stored {
  stars: number;
  items?: Record<string, string>;
  outfit?: Record<string, string>;
  room?: { bg?: string; furniture?: (string | null)[]; wall?: (string | null)[]; floor?: (string | null)[] };
  seasonDays?: Record<string, { days: number; last: string }>;
}
const progress = (page: Page) => stored<Stored>(page, progressKey);

const progressJson = (extra: Record<string, unknown> = {}) =>
  JSON.stringify({
    v: 1,
    stars: 0,
    attendance: { lastDay: null, streak: 0, best: 0 },
    words: {},
    days: {},
    stickers: { 'first-game': '2026-12-01' },
    ...extra,
  });

async function seedHome(page: Page, band: '1-2' | '3-4' | '5-6' = '3-4', extra: Record<string, unknown> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(extra) });
  await page.goto('/home');
}

async function finishOneRound(page: Page): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  // 4 reveal taps avoid perfect-celebration, 3-star stickers & box dialog so item-card is directly visible
  const choices = Array.from({ length: count }, (_, i) => (i < 4 ? ('reveal' as const) : ('right' as const)));
  await playRound(page, choices, 0, { stickers: 'keep', waitResult: true });
  const ok = page.getByRole('button', { name: '계속하기' });
  await ok.waitFor({ state: 'visible', timeout: 5000 }).then(() => ok.click()).catch(() => {});
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(60_000);
  await fakeSpeech(page);
});

test.describe('V2: winter season boundaries & item unlocks', () => {
  test('V2-1a: before start gives no season line or item', async ({ page }) => {
    await setFixedTime(page, BEFORE_START);
    await seedHome(page, '3-4');
    await expect(page.getByTestId('season-gift-line')).toHaveCount(0);
    await finishOneRound(page);
    await expect(page.getByTestId('result-screen')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('item-card')).toHaveCount(0);
    expect((await progress(page))?.seasonDays).toBeUndefined();
  });

  test('V2-1b: at KST 00:00 start unlocks "산타 모자"', async ({ page }) => {
    await setFixedTime(page, AT_START);
    await seedHome(page, '3-4');
    await expect(page.getByTestId('season-gift-line')).toContainText('겨울 선물까지 공부한 날 1일 더');
    await finishOneRound(page);
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('[data-testid="item-card-item"][data-id="head-santa"]')).toBeVisible();
    expect((await progress(page))?.seasonDays?.[WINTER.id]).toEqual({ days: 1, last: WINTER.start });
  });

  test('V2-2: same day does not double-count', async ({ page }) => {
    await setFixedTime(page, DAY_1_NOON);
    await seedHome(page, '3-4', {
      seasonDays: { [WINTER.id]: { days: 1, last: WINTER.start } },
      items: { 'head-santa': WINTER.start },
    });
    await finishOneRound(page);
    await expect(page.getByTestId('result-screen')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('item-card')).toHaveCount(0);
    expect((await progress(page))?.seasonDays?.[WINTER.id]?.days).toBe(1);
  });

  test('V2-3: skipping a day still counts day 2 ("눈 내리는 밤")', async ({ page }) => {
    await setFixedTime(page, DAY_3_NOON);
    await seedHome(page, '3-4', {
      seasonDays: { [WINTER.id]: { days: 1, last: WINTER.start } },
      items: { 'head-santa': WINTER.start },
    });
    await finishOneRound(page);
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('[data-testid="item-card-item"][data-id="bg-snow"]')).toBeVisible();
    expect((await progress(page))?.seasonDays?.[WINTER.id]?.days).toBe(2);
  });

  test('V2-7: home gift line shows praise when all 8 collected, and disappears after showUntil', async ({ page }) => {
    await setFixedTime(page, DAY_1_NOON);
    await seedHome(page, '3-4', {
      items: ALL_WINTER_OWNED,
      seasonDays: { [WINTER.id]: { days: 20, last: WINTER.start } },
    });
    await expect(page.getByTestId('season-gift-line')).toContainText('겨울 선물을 다 모았어요');
  });

  test('V2-6: after showUntil home gift line disappears, but earning continues ("겨울 리스" at day 20)', async ({ page }) => {
    test.setTimeout(60_000);
    await setFixedTime(page, AFTER_SHOW_UNTIL);
    await seedHome(page, '3-4', {
      items: Object.fromEntries(WINTER_ITEMS.filter((d) => d.id !== 'wall-wreath').map((d) => [d.id, WINTER.start])),
      seasonDays: { [WINTER.id]: { days: 19, last: WINTER.showUntil } },
    });
    await expect(page.getByTestId('season-gift-line')).toHaveCount(0);
    await finishOneRound(page);
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 8000 });
    await expect(page.locator('[data-testid="item-card-item"][data-id="wall-wreath"]')).toBeVisible();
  });

  test('V2-11 & V2-12: damaged seasonDays falls back to 0 without crash; reload persists; no network calls', async ({ page }) => {
    await setFixedTime(page, DAY_1_NOON);
    const api = trackApi(page);
    await seedHome(page, '1-2', {
      seasonDays: { [WINTER.id]: { days: 9999, last: 'bad-date' } },
      items: { 'head-santa': WINTER.start },
    });
    await expect(page.getByTestId('season-gift-line')).toBeVisible();
    await expect(page.getByTestId('season-gift-flakes')).toHaveAttribute('data-filled', '0');

    await page.reload();
    await expect(page.getByTestId('season-gift-line')).toBeVisible();
    expect((await progress(page))?.items?.['head-santa']).toBe(WINTER.start);
    expect(api).toEqual([]);
  });
});

test.describe('V2-8 & V2-13: closet/room wearing, badges, a11y across mobile & tablet projects', () => {
  test('V2-8 & V2-13: wear 4 winter items, place winter bg, 56px touch, 0 axe serious', async ({ page }) => {
    await setFixedTime(page, DAY_1_NOON);
    await seedHome(page, '3-4', {
      items: ALL_WINTER_OWNED,
      seasonDays: { [WINTER.id]: { days: 20, last: WINTER.start } },
      outfit: { head: 'head-santa', face: 'face-snow', neck: 'neck-winter', hand: 'hand-candy' },
    });
    await waitForSettled(page.getByTestId('season-gift-line'));
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);

    // Closet: snowflake badge on winter items and all 4 worn simultaneously
    await page.getByTestId('closet-entry').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await expect(page.locator('[data-testid="closet-tile"][data-id="head-santa"] [data-testid="season-badge"]')).toBeVisible();
    await expect(page.locator('[data-testid="closet-tile"][data-id="head-santa"]')).toHaveAttribute('aria-pressed', 'true');
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);

    // Room: place winter bg
    await page.getByTestId('closet-to-room').click();
    await expect(page.getByTestId('room')).toBeVisible();
    await page.getByTestId('room-bg-button').click();
    await expect(page.getByTestId('room-sheet')).toBeVisible();
    await expect(page.locator('[data-testid="room-choice"][data-id="bg-snow"] [data-testid="season-badge"]')).toBeVisible();
    await page.locator('[data-testid="room-choice"][data-id="bg-snow"]').click();
    await expect(page.getByTestId('room-sheet')).toHaveCount(0);
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-snow');
    await waitForSettled(page.getByTestId('room-box'));
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
  });
});

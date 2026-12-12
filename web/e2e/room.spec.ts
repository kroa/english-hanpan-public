import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, progressKey, seed, stored, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * My room (T145 V4b, docs/design/decorate-v2-room-grid.md 1안):
 * compat view-mode cell sheet, background, placing/moving/clearing saved to `roomGrid` (preserving legacy `room`),
 * Mongle outfit display, and navigation to/from closet. Production build, 390×844 and 820×1180.
 */
type Band = '1-2' | '3-4' | '5-6';
const shots = process.env.CLOSET_SHOTS_DIR ?? '';

interface Stored {
  room?: { bg?: string; furniture: (string | null)[]; wall: (string | null)[]; floor: (string | null)[] };
  roomGrid?: { v: number; bg?: string; cells: Record<string, { zone: string; col: number; row: number }> };
  unseenItems?: string[];
}
const progressJson = (stars: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...extra });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function openRoom(page: Page, band: Band, stars: number, extra: Record<string, unknown> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(stars, extra) });
  await page.goto('/home');
  await page.getByTestId('room-entry').click();
  await expect(page.getByTestId('room')).toBeVisible();
  await waitForSettled(page.getByTestId('room-box'));
}

const cell = (page: Page, zone: 'wall' | 'floor', col: number, row: number) =>
  page.locator(`[data-testid="room-cell"][data-zone="${zone}"][data-col="${String(col)}"][data-row="${String(row)}"]`);
const choice = (page: Page, id: string) => page.locator(`[data-testid="room-choice"][data-id="${id}"]`);
const progress = (page: Page) => stored<Stored>(page, progressKey);

async function settleSheet(page: Page): Promise<void> {
  await expect(page.getByTestId('room-sheet')).toBeVisible();
  await waitForSettled(page.getByTestId('room-choices').locator('li').last());
  await waitForSettled(page.getByTestId('room-sheet'));
}

async function shot(page: Page, name: string, band: Band, testInfo: { project: { name: string } }): Promise<void> {
  if (shots === '') return;
  mkdirSync(shots, { recursive: true });
  await page.screenshot({ path: `${shots}/${name}-${band}-${testInfo.project.name}.png`, animations: 'disabled' });
}

test.describe('room basics', () => {
  test('home card shows the dot for new room items; the room starts empty with 14 grid cells (wall 5 + floor 9); nothing is sent', async ({
    page,
  }) => {
    const api = trackApi(page);
    await seed(page, { [PROFILE_KEY]: profileJson('3-4'), [progressKey]: progressJson(12) });
    await page.goto('/home');
    await expect(page.getByTestId('room-entry')).toHaveAttribute('data-new', 'true');
    await expect(page.getByTestId('closet-entry')).toHaveAttribute('data-new', 'true');
    await page.getByTestId('room-entry').click();
    await expect(page.getByTestId('room-cell')).toHaveCount(14);
    await expect(page.locator('[data-testid="room-cell"][data-empty="true"]')).toHaveCount(14);
    await expect(page.getByTestId('room-mongle')).toHaveAttribute('aria-hidden', 'true');
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-cream');
    expect(api).toEqual([]);
  });

  test('every cell is a 56px+ target inside the 4:3 box', async ({ page }) => {
    await openRoom(page, '3-4', 12);
    const box = await page.getByTestId('room-box').boundingBox();
    expect(box).not.toBeNull();
    if (!box) return;
    expect(Math.abs(box.width / box.height - 4 / 3)).toBeLessThan(0.03);
    for (const s of await page.getByTestId('room-cell').all()) {
      const b = await s.boundingBox();
      expect(b).not.toBeNull();
      if (!b) continue;
      expect(b.width).toBeGreaterThanOrEqual(55.5);
      expect(b.height).toBeGreaterThanOrEqual(55.5);
      expect(b.x).toBeGreaterThanOrEqual(box.x - 1);
      expect(b.x + b.width).toBeLessThanOrEqual(box.x + box.width + 1);
      expect(b.y + b.height).toBeLessThanOrEqual(box.y + box.height + 1);
    }
  });
});

test.describe('background', () => {
  test('the sheet lists what is owned; choosing saves to roomGrid; the cream room removes the stored bg', async ({ page }) => {
    await openRoom(page, '3-4', 12);
    await page.getByTestId('room-bg-button').click();
    await settleSheet(page);
    await expect(page.getByTestId('room-choice')).toHaveCount(2);
    await expect(choice(page, 'bg-sky')).toHaveAttribute('data-new', 'true');
    await choice(page, 'bg-sky').click();
    await expect(page.getByTestId('room-sheet')).toHaveCount(0);
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-sky');
    expect((await progress(page))?.roomGrid?.bg).toBe('bg-sky');
    expect((await progress(page))?.unseenItems ?? []).not.toContain('bg-sky');

    await page.getByTestId('room-bg-button').click();
    await settleSheet(page);
    await expect(choice(page, 'bg-sky')).toHaveAttribute('aria-pressed', 'true');
    await choice(page, 'bg-cream').click();
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-cream');
    expect((await progress(page))?.roomGrid).not.toHaveProperty('bg');
  });
});

test.describe('placing (view-mode compat sheet)', () => {
  test('place, move to another cell, and clear; only owned items of that zone are offered', async ({ page }) => {
    await openRoom(page, '3-4', 70);
    await cell(page, 'floor', 0, 0).click();
    await settleSheet(page);
    await expect(page.getByTestId('room-choice')).toHaveCount(2); // furn-bed + floor-plant (both belong to floor zone)
    await expect(choice(page, 'furn-bed')).toBeVisible();
    await choice(page, 'furn-bed').click();
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');
    expect((await progress(page))?.roomGrid?.cells['furn-bed']).toEqual({ zone: 'floor', col: 0, row: 0 });

    await cell(page, 'floor', 4, 0).click();
    await settleSheet(page);
    await choice(page, 'furn-bed').click();
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-empty', 'true');
    await expect(cell(page, 'floor', 4, 0)).toHaveAttribute('data-item', 'furn-bed');
    expect((await progress(page))?.roomGrid?.cells['furn-bed']).toEqual({ zone: 'floor', col: 4, row: 0 });

    await cell(page, 'wall', 0, 0).click();
    await settleSheet(page);
    await expect(page.getByTestId('room-choice')).toHaveCount(0);
    await page.getByTestId('room-close').click();
    await expect(page.getByTestId('room-sheet')).toHaveCount(0);

    await cell(page, 'floor', 4, 0).click();
    await settleSheet(page);
    await page.getByTestId('room-remove').click();
    await expect(cell(page, 'floor', 4, 0)).toHaveAttribute('data-empty', 'true');
    expect((await progress(page))?.roomGrid?.cells['furn-bed']).toBeUndefined();
  });

  test('a stored item that is not owned, or on the wrong zone, is never drawn', async ({ page }) => {
    await openRoom(page, '3-4', 12, {
      room: { bg: 'bg-space', furniture: ['furn-desk', 'floor-plant', 'nope'], wall: ['furn-bed', null], floor: [null, null] },
    });
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-cream');
    await expect(page.locator('[data-testid="room-cell"][data-empty="false"]')).toHaveCount(0);
  });

  test('broken room data in storage still opens the room', async ({ page }) => {
    await openRoom(page, '3-4', 12, { room: 'x', roomGrid: 'broken', outfit: 5, items: [1] });
    await expect(page.getByTestId('room-cell')).toHaveCount(14);
  });

  test('Esc closes the sheet and focus returns to the cell', async ({ page }) => {
    await openRoom(page, '3-4', 70);
    await cell(page, 'floor', 2, 0).click();
    await settleSheet(page);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('room-sheet')).toHaveCount(0);
    await expect(cell(page, 'floor', 2, 0)).toBeFocused();
  });
});

test.describe('Mongle and the closet', () => {
  test('Mongle wears the saved outfit in the room, and the closet button leads back and forth', async ({ page }) => {
    await openRoom(page, '3-4', 12, { outfit: { head: 'head-ribbon' } });
    await expect(page.locator('[data-testid="room-mongle"] .mascot-slot-head > *')).not.toHaveCount(0);
    await page.getByTestId('room-to-closet').click();
    await expect(page.getByTestId('closet')).toBeVisible();
    await page.getByTestId('closet-to-room').click();
    await expect(page.getByTestId('room')).toBeVisible();
  });
});

test.describe('grade wording and checks', () => {
  for (const band of ['1-2', '3-4', '5-6'] as const) {
    test(`${band}: wording, layout, touch targets, axe, sheet too`, async ({ page }, testInfo) => {
      await openRoom(page, band, 130, {
        room: { bg: 'bg-sky', furniture: ['furn-bed', null, 'furn-desk'], wall: [null, null], floor: ['floor-plant', null] },
      });
      await expect(page.locator('h1')).toHaveText(band === '5-6' ? '내 공간' : '내 방');
      if (band === '1-2') await expect(page.locator('.room-hint')).toHaveCount(0);
      else await expect(page.locator('.room-hint')).toHaveText(band === '3-4' ? '빈칸을 누르면 놓을 수 있어요' : '빈칸을 눌러 소품을 놓아 보세요');
      await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');
      await expectNoHorizontalScroll(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      await shot(page, 'room', band, testInfo);
      await cell(page, 'wall', 0, 0).click();
      await settleSheet(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      await shot(page, 'room-sheet', band, testInfo);
    });
  }
});

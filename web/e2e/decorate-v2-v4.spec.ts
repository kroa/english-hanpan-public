import type { Page } from '@playwright/test';
import { expect, instrumentAudio, oscillatorCount, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, progressKey, seed, stored, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Decorate v2 V4 — Free-grid room editing (docs/specs/decorate-v2.md 4절, docs/design/decorate-v2-room-grid.md 1안).
 * Covers V4-1 ~ V4-14 across mobile (390×844) and tablet (820×1180).
 */
type Band = '1-2' | '3-4' | '5-6';

interface Stored {
  room?: { bg?: string; furniture: (string | null)[]; wall: (string | null)[]; floor: (string | null)[] };
  roomGrid?: { v: number; bg?: string; cells: Record<string, { zone: string; col: number; row: number }> };
}

const FLOOR_IDS = ['furn-bed', 'furn-desk', 'furn-shelf', 'furn-sofa', 'furn-rug', 'furn-chair', 'floor-plant', 'floor-books', 'floor-globe'];
const WALL_IDS = ['wall-clock', 'wall-frame', 'wall-map', 'wall-wreath', 'wall-constellation'];
const owning = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, '2026-11-20']));

const progressJson = (stars: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...extra });

const cell = (page: Page, zone: 'wall' | 'floor', col: number, row: number) =>
  page.locator(`[data-testid="room-cell"][data-zone="${zone}"][data-col="${String(col)}"][data-row="${String(row)}"]`);
const dockItem = (page: Page, id: string) => page.locator(`[data-testid="room-dock-item"][data-id="${id}"]`);
const progress = (page: Page, key = progressKey) => stored<Stored>(page, key);

async function openRoomEdit(page: Page, band: Band, stars: number, extra: Record<string, unknown> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(stars, extra) });
  await page.goto('/room');
  await expect(page.getByTestId('room')).toBeVisible();
  await waitForSettled(page.getByTestId('room-box'));
  await page.getByTestId('room-edit-start').click();
  await expect(page.getByTestId('room-dock')).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

test.describe('V4-1 ~ V4-3: edit mode, candidates, two-tap place/move, occupied guard', () => {
  test('V4-1 & V4-2 & V4-3 & V4-14: edit opens dock, shows + only on floor, two-tap place & move, occupied cell guarded, no network', async ({
    page,
  }) => {
    const api = trackApi(page);
    await openRoomEdit(page, '3-4', 130, { items: owning(['furn-bed', 'furn-desk']) });

    // V4-1: selecting furn-bed highlights 9 floor cells as candidates and 0 wall cells
    await dockItem(page, 'furn-bed').click();
    await expect(page.locator('[data-testid="room-cell"][data-zone="floor"][data-candidate="true"]')).toHaveCount(9);
    await expect(page.locator('[data-testid="room-cell"][data-zone="wall"][data-candidate="true"]')).toHaveCount(0);

    // V4-2: place on floor (0, 0), then tap again and move to (2, 0)
    await cell(page, 'floor', 0, 0).click();
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');
    await cell(page, 'floor', 0, 0).click();
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('aria-pressed', 'true');
    await cell(page, 'floor', 2, 0).click();
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-empty', 'true');
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-item', 'furn-bed');
    await expect(page.locator('[data-testid="room-cell"][data-item="furn-bed"]')).toHaveCount(1);

    // V4-3: cannot place another item on occupied (2, 0); gentle guidance without punitive wording
    await dockItem(page, 'furn-desk').click();
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-candidate', 'false');
    await cell(page, 'floor', 2, 0).click();
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-item', 'furn-bed');
    await expect(page.getByTestId('room-live')).toContainText('빈 칸을 골라 보세요');

    // Remove via selected "치우기"
    await page.keyboard.press('Escape');
    await cell(page, 'floor', 2, 0).click();
    await page.getByTestId('room-edit-remove').click();
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-empty', 'true');
    expect(api).toEqual([]);
  });
});

test.describe('V4-4: floor (8) and wall (4) caps', () => {
  test('shows full-room message at 8 floor items and 4 wall items without removing anything', async ({ page }) => {
    const fullFloorCells: Record<string, { zone: string; col: number; row: number }> = {};
    for (let i = 0; i < 8; i++) {
      const row = Math.floor(i / 5);
      const rawCol = i % 5;
      const col = row === 1 && rawCol >= 2 ? rawCol + 1 : rawCol;
      fullFloorCells[FLOOR_IDS[i] ?? ''] = { zone: 'floor', col, row };
    }
    for (let i = 0; i < 4; i++) {
      fullFloorCells[WALL_IDS[i] ?? ''] = { zone: 'wall', col: i, row: 0 };
    }

    await openRoomEdit(page, '3-4', 0, {
      items: owning([...FLOOR_IDS, ...WALL_IDS]),
      roomGrid: { v: 1, cells: fullFloorCells },
    });

    // 9th floor item
    await dockItem(page, FLOOR_IDS[8] ?? '').click();
    await expect(page.getByTestId('room-live')).toHaveText('방이 꽉 찼어요. 하나를 치워 볼까요?');
    await expect(page.locator('[data-testid="room-cell"][data-zone="floor"][data-empty="false"]')).toHaveCount(8);

    // 5th wall item
    await dockItem(page, WALL_IDS[4] ?? '').click();
    await expect(page.getByTestId('room-live')).toHaveText('방이 꽉 찼어요. 하나를 치워 볼까요?');
    await expect(page.locator('[data-testid="room-cell"][data-zone="wall"][data-empty="false"]')).toHaveCount(4);
  });
});

test.describe('V4-5 & V4-6: undo 10/11 and reset confirm sheet', () => {
  test('V4-5: undo restores up to 10 steps, 11th is disabled, and leaving clears history', async ({ page }) => {
    await openRoomEdit(page, '3-4', 0, { items: owning(['furn-bed']) });
    await expect(page.getByTestId('room-undo')).toBeDisabled();

    // Place once + move 10 times = 11 actions
    await dockItem(page, 'furn-bed').click();
    await cell(page, 'floor', 0, 0).click();
    const moves: readonly [number, number][] = [
      [1, 0],
      [2, 0],
      [3, 0],
      [4, 0],
      [0, 1],
      [1, 1],
      [3, 1],
      [4, 1],
      [0, 0],
      [1, 0],
    ];
    for (const [col, row] of moves) {
      // Select whichever cell currently holds furn-bed, then move to [col, row]
      await page.locator('[data-testid="room-cell"][data-item="furn-bed"]').click();
      await cell(page, 'floor', col, row).click();
    }
    await expect(cell(page, 'floor', 1, 0)).toHaveAttribute('data-item', 'furn-bed');

    for (let i = 0; i < 10; i++) {
      await expect(page.getByTestId('room-undo')).toBeEnabled();
      await page.getByTestId('room-undo').click();
    }
    // 11th undo is disabled (only 10 kept)
    await expect(page.getByTestId('room-undo')).toBeDisabled();
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');

    // Leaving room and returning clears undo stack
    await page.getByTestId('room-back').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await page.getByTestId('room-entry').click();
    await page.getByTestId('room-edit-start').click();
    await expect(page.getByTestId('room-undo')).toBeDisabled();
  });

  test('V4-6: reset opens confirm sheet, cancel keeps layout, confirm rearranges to preset cells keeping count and bg', async ({
    page,
  }) => {
    await openRoomEdit(page, '3-4', 0, {
      items: owning(['furn-bed', 'furn-desk', 'wall-clock', 'bg-sky']),
      roomGrid: {
        v: 1,
        bg: 'bg-sky',
        cells: {
          'furn-bed': { zone: 'floor', col: 4, row: 1 },
          'furn-desk': { zone: 'floor', col: 3, row: 1 },
          'wall-clock': { zone: 'wall', col: 4, row: 0 },
        },
      },
    });

    await page.getByTestId('room-reset').click();
    await expect(page.getByTestId('room-reset-sheet')).toBeVisible();
    await page.getByTestId('room-reset-cancel').click();
    await expect(page.getByTestId('room-reset-sheet')).toHaveCount(0);
    await expect(cell(page, 'floor', 4, 1)).toHaveAttribute('data-item', 'furn-bed');

    await page.getByTestId('room-reset').click();
    await page.getByTestId('room-reset-confirm').click();
    await expect(page.getByTestId('room-reset-sheet')).toHaveCount(0);
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-sky');
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-item', 'furn-desk');
    await expect(cell(page, 'wall', 1, 0)).toHaveAttribute('data-item', 'wall-clock');
  });
});

test.describe('V4-7 ~ V4-10: persistence, profile isolation, legacy migration, corrupt defense, ownership', () => {
  test('V4-7: persists across reload and isolates between profiles', async ({ page }) => {
    await openRoomEdit(page, '3-4', 0, { items: owning(['furn-bed']) });
    await dockItem(page, 'furn-bed').click();
    await cell(page, 'floor', 3, 0).click();
    await page.reload();
    await expect(cell(page, 'floor', 3, 0)).toHaveAttribute('data-item', 'furn-bed');

    // Switch to a second profile and confirm its room is empty
    const p2Key = 'hanpan:v1:progress:p2';
    const p2Progress = progressJson(0);
    await page.evaluate(
      ({ pk, p2, p2Data }) => {
        localStorage.setItem(
          pk,
          JSON.stringify({ v: 2, profile: { id: 'p2', nickname: '둘째', grade: 3, createdAt: '2026-11-22T00:00:00.000Z' } }),
        );
        localStorage.setItem(p2, p2Data);
      },
      { pk: PROFILE_KEY, p2: p2Key, p2Data: p2Progress },
    );
    await page.reload();
    await expect(page.getByTestId('room')).toBeVisible();
    await expect(page.locator('[data-testid="room-cell"][data-empty="true"]')).toHaveCount(14);
    await expect(page.locator('[data-testid="room-cell"][data-empty="false"]')).toHaveCount(0);
    expect((await progress(page, p2Key))?.roomGrid).toBeUndefined();
  });

  test('V4-8: migrates full legacy room (3 furniture, 2 wall, 2 floor) without loss or overlap', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      [progressKey]: progressJson(0, {
        items: owning(['bg-sky', 'furn-bed', 'furn-desk', 'furn-shelf', 'wall-clock', 'wall-frame', 'floor-plant', 'floor-books']),
        room: {
          bg: 'bg-sky',
          furniture: ['furn-bed', 'furn-desk', 'furn-shelf'],
          wall: ['wall-clock', 'wall-frame'],
          floor: ['floor-plant', 'floor-books'],
        },
      }),
    });
    await page.goto('/room');
    await expect(page.getByTestId('room-box')).toHaveAttribute('data-bg', 'bg-sky');
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-item', 'furn-desk');
    await expect(cell(page, 'floor', 4, 0)).toHaveAttribute('data-item', 'furn-shelf');
    await expect(cell(page, 'floor', 1, 1)).toHaveAttribute('data-item', 'floor-plant');
    await expect(cell(page, 'floor', 3, 1)).toHaveAttribute('data-item', 'floor-books');
    await expect(cell(page, 'wall', 1, 0)).toHaveAttribute('data-item', 'wall-clock');
    await expect(cell(page, 'wall', 3, 0)).toHaveAttribute('data-item', 'wall-frame');
  });

  test('V4-9 & V4-10: ignores corrupt/unknown/out-of-bounds/wrong-zone entries and never offers unowned items', async ({ page }) => {
    await openRoomEdit(page, '3-4', 0, {
      items: owning(['furn-bed']),
      roomGrid: {
        v: 1,
        cells: {
          'furn-bed': { zone: 'floor', col: 0, row: 0 },
          'furn-desk': { zone: 'floor', col: 1, row: 0 }, // unowned
          'unknown-id': { zone: 'floor', col: 2, row: 0 }, // unknown
          'wall-clock': { zone: 'floor', col: 3, row: 0 }, // wrong zone
          'furn-sofa': { zone: 'floor', col: 99, row: 0 }, // out of bounds
          'furn-rug': { zone: 'floor', col: 2, row: 1 }, // blocked Mongle cell
        },
      },
    });
    await expect(page.locator('[data-testid="room-cell"][data-empty="false"]')).toHaveCount(1);
    await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');
    await expect(dockItem(page, 'furn-desk')).toHaveCount(0);
    await expect(page.getByTestId('room')).not.toContainText(/가격|확률|유료|한정/);
  });
});

test.describe('V4-11 ~ V4-13: 56px targets, keyboard Tab/Enter, axe, reduced motion & grade 1-2 coach', () => {
  test('V4-11 & V4-12: 56px+ targets, no overlap with Mongle, keyboard Tab/Enter placement, 0 axe violations', async ({ page }) => {
    await openRoomEdit(page, '3-4', 0, { items: owning(['furn-bed']) });
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);

    // Every cell has meaningful aria-label
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('aria-label', '바닥 1줄 3번째 칸, 비어 있음');

    // Keyboard Tab/Enter: select dock item -> focus target cell -> Enter
    await dockItem(page, 'furn-bed').focus();
    await page.keyboard.press('Enter');
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('aria-label', '바닥 1줄 3번째 칸, 비어 있음, 놓을 수 있어요');
    await cell(page, 'floor', 2, 0).focus();
    await page.keyboard.press('Enter');
    await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-item', 'furn-bed');
  });

  test.describe('V4-13: reduced motion + mute + grade 1-2 finger coach', () => {
    test.use({ reducedMotion: 'reduce' });

    test('grade 1-2 shows finger coach once, moves with reduced motion, and respects mute', async ({ page }) => {
      await instrumentAudio(page);
      await seed(page, { [PROFILE_KEY]: profileJson('1-2'), [progressKey]: progressJson(0, { items: owning(['furn-bed']) }) });
      await page.goto('/room');
      await expect(page.getByTestId('room')).toBeVisible();
      await waitForSettled(page.getByTestId('room-box'));

      await page.getByTestId('mute-button').click();
      await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');

      await page.getByTestId('room-edit-start').click();
      await expect(page.getByTestId('room-dock')).toBeVisible();
      await expect(page.getByTestId('room-finger-coach')).toBeVisible();
      await dockItem(page, 'furn-bed').click();
      await expect(page.getByTestId('room-finger-coach')).toHaveCount(0);
      await cell(page, 'floor', 0, 0).click();
      await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-item', 'furn-bed');

      // Move placed item with reduced motion while muted
      await cell(page, 'floor', 0, 0).click();
      await cell(page, 'floor', 2, 0).click();
      await expect(cell(page, 'floor', 0, 0)).toHaveAttribute('data-empty', 'true');
      await expect(cell(page, 'floor', 2, 0)).toHaveAttribute('data-item', 'furn-bed');
      expect(await oscillatorCount(page)).toBe(0);

      await expectTouchTargets(page);
      await expectNoHorizontalScroll(page);
      await expectNoSeriousA11yViolations(page);
    });
  });
});

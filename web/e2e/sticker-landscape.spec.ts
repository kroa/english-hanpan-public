import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, tapToday, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectRewardMascotClear, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Stickers on landscape screens (sticker-screens.md 4-2, landscape-layout.md): tablet-landscape project (1280×800, touch).
 * Home button in the left column, 5~6 columns in the book with 12 cells on one screen, big view as a right panel,
 * overlay without the mascot on very low windows.
 */
const STICKERS = (JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as { stickers: { id: string; set: string; condition: { kind: string; packId?: string } }[] }).stickers.filter((d) => d.set === 'basic');
type Band = '1-2' | '3-4' | '5-6';
/** Setup-free profiles in these tests are grade 2 / 4 / 6 (profileJson saves the upper grade of the band). */
const GRADE: Record<Band, number> = { '1-2': 2, '3-4': 4, '5-6': 6 };
/** What the book lists for a band's grade when the child owns `owned`: other grades' empty pack slots are hidden (grade-screens.md 5절). */
const listedFor = (band: Band, owned: readonly string[]): number =>
  STICKERS.filter((d) => owned.includes(d.id) || d.condition.kind !== 'pack' || d.condition.packId?.startsWith(`g${String(GRADE[band])}-`) === true).length;
/** The pack sticker of the grade's free pack (the pack "오늘의 한 판" plays): g2-food, g4-town, g6-nature. The round must not earn a second sticker. */
const PACK: Record<Band, string> = { '1-2': 'pack-food', '3-4': 'pack-places', '5-6': 'pack-nature' };
/** Owned once the round is over: the seed plus 연속 3일 (streak 2 -> 3). */
const ownedAfterRound = (band: Band) => ['first-game', PACK[band], 'perfect', 'streak-3'];
const progressJson = (band: Band) =>
  JSON.stringify({
    v: 1,
    stars: 2,
    attendance: { lastDay: '2026-11-21', streak: 2, best: 2 },
    words: {},
    days: {},
    stickers: { 'first-game': '2026-11-20', [PACK[band]]: '2026-11-20', perfect: '2026-11-21' },
    unseen: ['first-game'],
  });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function finishRound(page: Page): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep' });
}

for (const band of ['1-2', '3-4', '5-6'] as const) {
  test(`${band} 1280×800: home button in the left column, overlay, book on one screen, right panel; axe clean`, async ({ page }) => {
    test.slow(); // a round plus four screens with axe
    await page.setViewportSize({ width: 1280, height: 800 });
    await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(band) });
    await page.goto('/home');
    await waitForEntrance(page);
    const button = await page.getByTestId('sticker-book-button').boundingBox();
    const column = await page.locator('.home-col--main').boundingBox();
    const packs = await page.getByTestId('home-packs-column').boundingBox();
    if (!button || !column || !packs) throw new Error('missing boxes');
    expect(button.x + button.width).toBeLessThanOrEqual(column.x + column.width + 0.5);
    expect(button.x + button.width).toBeGreaterThan(column.x + column.width - 8);
    expect(button.x + button.width).toBeLessThan(packs.x);
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(1);
    const cta = await page.getByTestId('today-button').boundingBox();
    expect((cta?.y ?? 0) + (cta?.height ?? 0)).toBeLessThanOrEqual(800);

    await finishRound(page);
    const overlay = page.getByTestId('sticker-reward');
    await expect(overlay).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    await waitForSettled(page.getByTestId('sticker-reward-book'));
    await expect(page.locator('.sticker-reward-mascot')).toBeVisible();
    await expectRewardMascotClear(page);
    for (const id of ['sticker-reward-item', 'sticker-reward-book', 'sticker-reward-close']) {
      const box = await page.getByTestId(id).first().boundingBox();
      expect((box?.y ?? -1) >= 0 && (box?.y ?? 0) + (box?.height ?? 0) <= 800, id).toBe(true);
    }
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    await page.getByTestId('sticker-reward-book').click();

    await expect(page.getByTestId('sticker-book')).toBeVisible();
    await waitForEntrance(page);
    await waitForSettled(page.getByTestId('sticker-grid'));
    const columns = await page.getByTestId('sticker-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
    expect(columns).toBeGreaterThanOrEqual(5);
    expect(columns).toBeLessThanOrEqual(6);
    const cells = page.getByTestId('sticker-cell');
    expect(await cells.count()).toBe(listedFor(band, ownedAfterRound(band)));
    // the first 12 cells fit the first screen (T100); a grade shows fewer than 12 when other grades' empty slots are hidden
    for (let i = 0; i < Math.min(12, await cells.count()); i++) {
      const box = await cells.nth(i).boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0), `cell ${i} in the first screen`).toBeLessThanOrEqual(800);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(140);
    }
    // progress joins the top bar
    const bar = await page.locator('.book-bar').boundingBox();
    const prog = await page.getByTestId('sticker-progress').boundingBox();
    expect(Math.abs((prog?.y ?? 0) + (prog?.height ?? 0) / 2 - ((bar?.y ?? 0) + (bar?.height ?? 0) / 2))).toBeLessThanOrEqual(4);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);

    await page.locator('[data-testid="sticker-cell"][data-id="streak-3"]').click();
    const detail = page.getByTestId('sticker-detail');
    await waitForSettled(detail);
    const panel = await detail.boundingBox();
    expect(panel?.width).toBeCloseTo(360, 0);
    expect((panel?.x ?? 0) + (panel?.width ?? 0)).toBeCloseTo(1280, 0);
    expect(panel?.height).toBeCloseTo(800, 0);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    await page.getByTestId('sticker-detail-scrim').click({ position: { x: 40, y: 400 } });
    await expect(detail).toHaveCount(0);
  });
}

test('844×390 phone sideways (XL): overlay without the mascot, sticker fits; book scrolls without horizontal scroll', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 390 });
  await seed(page, { [PROFILE_KEY]: profileJson('3-4'), [progressKey]: progressJson('3-4') });
  await page.goto('/home');
  await finishRound(page);
  await expect(page.getByTestId('sticker-reward')).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
  await expect(page.locator('.sticker-reward-mascot')).toBeHidden();
  const art = await page.getByTestId('sticker-reward-item').first().boundingBox();
  expect(art?.height ?? 999).toBeLessThanOrEqual(390 - 240 + 1);
  await expectNoHorizontalScroll(page);
  await page.getByTestId('sticker-reward-book').click();
  await expect(page.getByTestId('sticker-cell')).toHaveCount(listedFor('3-4', ownedAfterRound('3-4')));
  await waitForSettled(page.getByTestId('sticker-grid'));
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page);
  await expect(page.locator('.book-cell-day').first()).toBeHidden();
});

test('1280×800 three stickers: the mascot stays 12px clear of the grid and the name box', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await seed(page, {
    [PROFILE_KEY]: profileJson('1-2'),
    [progressKey]: JSON.stringify({ v: 1, stars: 9, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-20' }, unseen: [] }),
  });
  await page.goto('/home');
  await finishRound(page);
  await expect(page.getByTestId('sticker-reward')).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
  await waitForSettled(page.getByTestId('sticker-reward-book'));
  await expect(page.getByTestId('sticker-reward-item')).toHaveCount(3);
  await expectRewardMascotClear(page);
});

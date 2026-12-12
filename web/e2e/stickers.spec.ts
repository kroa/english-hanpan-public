import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, closeBoxDialog, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectRewardMascotClear, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Stickers (T16, streak-stickers.md 5·8절, sticker-screens.md 7절): awarding at the result, the overlay, the book, the big
 * view and the home button. Clock fixed at NOON = Sunday 2026-11-22 12:00 KST. Production build, 390×844 and 820×1180.
 */
type Band = '1-2' | '3-4' | '5-6';
const PACK: Record<Band, string> = { '1-2': 'pack-food', '3-4': 'pack-places', '5-6': 'pack-nature' }; // the free pack of grade 2 / 4 / 6 (the setup buttons save the upper grade)
/** Every basic sticker id in book order, straight from the data (the count follows the catalog). */
const ALL: string[] = (JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as { stickers: { id: string; set: string; order: number }[] }).stickers
  .filter((d) => d.set === 'basic')
  .sort((a, b) => a.order - b.order)
  .map((d) => d.id);
/** Grade of each pack sticker (from the pack id g<grade>-...): the book hides other grades' empty slots (grade-screens.md 5절). */
const PACK_GRADE: Record<string, number> = Object.fromEntries(
  (JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as { stickers: { id: string; condition: { kind: string; packId?: string } }[] }).stickers
    .filter((d) => d.condition.kind === 'pack')
    .map((d) => [d.id, Number(/^g(\d)-/.exec(d.condition.packId ?? '')?.[1])]),
);
const GRADE_OF_BAND = { '1-2': 2, '3-4': 4, '5-6': 6 } as const;
/** What the book lists for a band's grade: everything owned, plus every empty slot except other grades' pack stickers. */
const shown = (band: Band, owned: readonly string[] = []): string[] =>
  ALL.filter((id) => owned.includes(id) || !(id in PACK_GRADE) || PACK_GRADE[id] === GRADE_OF_BAND[band]);

interface Stored {
  stars: number;
  stickers?: Record<string, string>;
  unseen?: string[];
}
interface Seed {
  stars?: number;
  lastDay?: string | null;
  streak?: number;
  best?: number;
  stickers?: Record<string, string>;
  unseen?: string[];
}
const progressJson = ({ stars = 0, lastDay = null, streak = 0, best = streak, stickers, unseen }: Seed) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay, streak, best }, words: {}, days: {}, ...(stickers ? { stickers } : {}), ...(unseen ? { unseen } : {}) });
const owning = (ids: readonly string[], day = '2026-11-20') => Object.fromEntries(ids.map((id) => [id, day]));

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function seedProgress(page: Page, band: Band, p: Seed | null, extra: Record<string, string> = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), ...(p ? { [progressKey]: progressJson(p) } : {}), ...extra });
}

/** A round from home; `wrong` questions answered on the second try (fewer stars). Leaves the overlay alone. */
async function finishRound(page: Page, wrong = 0): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, (_, i) => (i < wrong ? 'second' : 'right')), 0, { stickers: 'keep' });
}

const overlay = (page: Page) => page.getByTestId('sticker-reward');
const result = (page: Page) => page.getByTestId('result-screen');
const progress = (page: Page) => stored<Stored>(page, progressKey);
const rewardIds = (page: Page) => page.getByTestId('sticker-reward-item').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')));
const cell = (page: Page, id: string) => page.locator(`[data-testid="sticker-cell"][data-id="${id}"]`);

test.describe('awarding at the result (streak-stickers.md 8절)', () => {
  test('first round: the start sticker shows after the streak chip and lands in the book in colour; nothing is sent', async ({ page }) => {
    const api = trackApi(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __times: { result?: number; chipDone?: number; overlay?: number; done?: number } };
      w.__times = {};
      new MutationObserver(() => {
        const now = performance.now();
        const t = w.__times;
        if (t.result === undefined && document.querySelector('[data-testid="result-screen"]')) t.result = now;
        if (t.chipDone === undefined && document.querySelector('[data-testid="streak-chip"][data-phase="done"]')) t.chipDone = now;
        if (t.overlay === undefined && document.querySelector('[data-testid="sticker-reward"]')) t.overlay = now;
        if (t.done === undefined && document.querySelector('[data-testid="sticker-reward"][data-phase="done"]')) t.done = now;
      }).observe(document, { subtree: true, childList: true, attributes: true });
    });
    await seedProgress(page, '3-4', null);
    await page.goto('/home');
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(0);
    await finishRound(page, 3);
    await expect(result(page)).toHaveAttribute('data-stickers', '2');
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    expect(await rewardIds(page)).toEqual(['first-game', 'pack-places']);
    await expect(page.getByTestId('sticker-reward-name')).toHaveText('새 스티커 2개를 받았어요!');
    const t = await page.evaluate(() => (window as unknown as { __times: Record<string, number> }).__times);
    const { result: opened = 0, chipDone = 0, overlay: shown = 0, done = Infinity } = t;
    expect(shown - chipDone).toBeGreaterThanOrEqual(0); // after the chip
    expect(shown - opened).toBeGreaterThanOrEqual(1500);
    expect(done - shown).toBeLessThanOrEqual(2000); // the show ends within 2s
    // buttons stay: no auto close
    await page.waitForTimeout(600);
    await expect(overlay(page)).toBeVisible();
    await expect(page.getByTestId('sticker-reward-book')).toBeFocused();
    expect((await progress(page))?.stickers).toEqual({ 'first-game': '2026-11-22', 'pack-places': '2026-11-22' });
    expect((await progress(page))?.unseen).toEqual(['first-game', 'pack-places']);

    await page.getByTestId('sticker-reward-book').click();
    await expect(page.getByTestId('sticker-book')).toBeVisible();
    await expect(cell(page, 'first-game')).toHaveAttribute('data-owned', 'true');
    await expect(cell(page, 'first-game')).toHaveAttribute('data-new', 'true');
    await expect(cell(page, 'streak-3')).toHaveAttribute('data-owned', 'false');
    await expect(page.getByTestId('sticker-progress')).toHaveAttribute('data-owned', '2');
    expect(api).toEqual([]);
  });

  test('one sticker: name and cheer, sound once, Esc closes back to the final result; stars and chip do not replay', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __stickerSound: number };
      w.__stickerSound = 0;
      const original = AudioParam.prototype.setValueAtTime; // eslint-disable-line @typescript-eslint/unbound-method
      AudioParam.prototype.setValueAtTime = function setValueAtTime(this: AudioParam, value: number, time: number) {
        if (value === 1319) w.__stickerSound += 1; // E6, the middle note of "sticker" only
        return original.call(this, value, time);
      };
    });
    await seedProgress(page, '3-4', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-places', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    expect(await rewardIds(page)).toEqual(['streak-3']);
    await expect(page.getByTestId('sticker-reward-name')).toHaveText('불꽃');
    await expect(page.getByTestId('sticker-reward-cheer')).toHaveText('3일 연속이야, 멋져!');
    await expect.poll(() => page.evaluate(() => (window as unknown as { __stickerSound: number }).__stickerSound)).toBe(1);
    await expect(overlay(page)).toHaveAttribute('role', 'dialog');
    await expect(overlay(page)).toHaveAttribute('aria-modal', 'true');
    await page.keyboard.press('Escape');
    await expect(overlay(page)).toHaveCount(0);
    await expect(result(page)).toHaveAttribute('data-sticker-stage', 'closed');
    await expect(page.getByTestId('streak-chip')).toHaveAttribute('data-phase', 'done');
    await waitForSettled(page.locator('.result-bar'));
    await expect(page.getByRole('button', { name: '홈으로' })).toBeVisible();
  });

  test('a tap during the show jumps to the end; a tap on the dark area then closes', async ({ page }) => {
    await seedProgress(page, '3-4', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-places', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toBeVisible({ timeout: 5000 });
    await expect(overlay(page)).toHaveAttribute('data-phase', 'running');
    await overlay(page).click({ position: { x: 10, y: 10 } });
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 300 });
    await expect(overlay(page)).toHaveAttribute('data-skipped', 'true');
    await expect(page.getByTestId('sticker-confetti')).toHaveCount(0);
    await expect(page.getByTestId('sticker-reward-book')).toBeVisible();
    // the award was saved before the show: skipping keeps it
    expect((await progress(page))?.stickers?.['streak-3']).toBe('2026-11-22');
    await overlay(page).click({ position: { x: 10, y: 10 } });
    await expect(overlay(page)).toHaveCount(0);
  });

  test('left alone, the show ends within 2 seconds and waits on its buttons', async ({ page }) => {
    await seedProgress(page, '3-4', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-places', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toBeVisible({ timeout: 5000 });
    const opened = Date.now();
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 2000 });
    expect(Date.now() - opened).toBeLessThanOrEqual(2000);
    await expect(overlay(page)).toHaveAttribute('data-skipped', 'false');
    await page.getByTestId('sticker-reward-close').click();
    await expect(overlay(page)).toHaveCount(0);
  });

  test('stars boundary: 9 → no star sticker; the round that reaches 10 gives it', async ({ page }) => {
    test.slow(); // two rounds
    // owns everything but 별 10; 6 + a 3-star round = 9, then 9 + 1 = 10
    await seedProgress(page, '3-4', { stars: 6, lastDay: '2026-11-22', streak: 1, stickers: owning(ALL.filter((id) => id !== 'stars-10')) });
    await page.goto('/home');
    await finishRound(page);
    await expect(result(page)).toHaveAttribute('data-stars', '3');
    expect((await progress(page))?.stars).toBe(9);
    await expect(result(page)).toHaveAttribute('data-stickers', '0');
    await page.waitForTimeout(1900);
    await expect(overlay(page)).toHaveCount(0);
    await closeBoxDialog(page); // the first round of the day also brings a box (T112)
    await page.getByRole('button', { name: '한 번 더' }).click();
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    // all but one on the second try: 1 star
    await playRound(page, Array.from({ length: count }, (_, i) => (i === 0 ? 'right' : 'second')), 0, { stickers: 'keep' });
    await expect(result(page)).toHaveAttribute('data-stars', '1');
    expect((await progress(page))?.stars).toBe(10);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    expect(await rewardIds(page)).toEqual(['stars-10']);
  });

  test('streak boundary: day 2 → no streak sticker, day 3 → 불꽃; the same day again gives nothing twice', async ({ page }) => {
    test.slow(); // three rounds
    const others = owning(ALL.filter((id) => !id.startsWith('streak-')));
    await seedProgress(page, '5-6', { stars: 50, lastDay: '2026-11-21', streak: 1, stickers: others });
    await page.goto('/home');
    await finishRound(page);
    await expect(page.getByTestId('streak-chip')).toHaveAttribute('data-streak', '2');
    await expect(result(page)).toHaveAttribute('data-stickers', '0');

    // a fresh page: streak 2 through yesterday
    await page.evaluate(
      ([k, v]) => { localStorage.setItem(k, v); },
      [progressKey, progressJson({ stars: 50, lastDay: '2026-11-21', streak: 2, stickers: others })] as const,
    );
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    expect(await rewardIds(page)).toEqual(['streak-3']);
    await expect(page.getByTestId('sticker-reward-name')).toHaveText('불꽃');
    await expect(page.getByTestId('sticker-reward-cheer')).toHaveText('3일 연속 출석했어요.');
    await page.getByTestId('sticker-reward-close').click();
    await closeBoxDialog(page); // the first round of the day also brings a box (T112)
    await page.getByRole('button', { name: '한 번 더' }).click();
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers: 'keep' });
    await expect(result(page)).toHaveAttribute('data-stickers', '0');
    expect((await progress(page))?.stickers?.['streak-3']).toBe('2026-11-22');
  });

  test('two conditions in one round: both together, one overlay; a second finish of the pack gives no pack sticker', async ({ page }) => {
    test.slow(); // two rounds
    await seedProgress(page, '1-2', { stars: 7, lastDay: '2026-11-22', streak: 1, stickers: owning(['first-game']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    await waitForSettled(page.getByTestId('sticker-reward-book'));
    await expectRewardMascotClear(page);
    expect(await rewardIds(page)).toEqual(['stars-10', 'perfect', 'pack-food']);
    await expect(page.getByTestId('sticker-reward-name')).toHaveText('스티커 3개!');
    await expect(overlay(page)).toHaveCount(1);
    // a sticker's name shows when tapped after the show
    await page.locator('[data-testid="sticker-reward-item"][data-id="perfect"] button').click();
    await expect(page.getByTestId('sticker-reward-picked')).toHaveText('만점');
    await expect(overlay(page)).toBeVisible();
    await page.getByTestId('sticker-reward-close').click();
    await closeBoxDialog(page); // the first round of the day also brings a box (T112)
    await page.getByRole('button', { name: /한 번 더/ }).click();
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    await playRound(page, Array.from({ length: count }, () => 'second' as const), 0, { stickers: 'keep' });
    await expect(result(page)).toHaveAttribute('data-stickers', '0');
  });

  test('stickers wiped by an older app come back on the next round (re-judged from the current state)', async ({ page }) => {
    await seedProgress(page, '3-4', { stars: 40, lastDay: '2026-11-21', streak: 7, best: 7 });
    await page.goto('/home');
    await finishRound(page, 3);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    expect(await rewardIds(page)).toEqual(['first-game', 'streak-3', 'streak-7', 'stars-10', 'stars-30', 'pack-places']);
    await expect(page.getByTestId('sticker-reward-name')).toHaveText('새 스티커 6개를 받았어요!');
    await expect(page.getByTestId('sticker-reward-more')).toHaveCount(0);
  });
});

test.describe('book (sticker-screens.md 3절)', () => {
  test('every cell in the fixed order; owned in colour with a date, empty ones a silhouette and a hint; no lock or price', async ({ page }) => {
    await seedProgress(page, '3-4', { stickers: { 'first-game': '2026-11-20', 'streak-3': '2026-11-22' } });
    await page.goto('/stickers');
    await waitForEntrance(page);
    const cells = page.getByTestId('sticker-cell');
    const listed = shown('3-4', ['first-game', 'streak-3']);
    await expect(cells).toHaveCount(listed.length);
    expect(await cells.evaluateAll((els) => els.map((e) => e.getAttribute('data-id')))).toEqual(listed);
    await expect(page.getByTestId('sticker-progress')).toContainText(`2 / ${String(listed.length)}`);
    await expect(cell(page, 'first-game')).toContainText('새싹');
    await expect(cell(page, 'first-game')).toContainText('11월 20일');
    await expect(cell(page, 'first-game')).toHaveAccessibleName(/^새싹 스티커\s*11월 20일$/);
    await expect(cell(page, 'streak-7')).toContainText('7일 연속으로 하면 받아요');
    await expect(cell(page, 'streak-7')).toHaveAccessibleName(/^7일 연속으로 하면 받아요\s*, 받기 전$/);
    const plate = cell(page, 'streak-7').locator('.sticker-plate');
    await expect(plate).toHaveAttribute('data-owned', 'false');
    expect(await plate.locator('.sticker-emoji').evaluate((el) => getComputedStyle(el).filter)).toContain('grayscale(1)');
    // what a child sees (screen-reader-only words such as "받기 전" are not on screen)
    const text = await page.getByTestId('sticker-book').evaluate((el) => {
      const copy = el.cloneNode(true) as HTMLElement;
      for (const sr of copy.querySelectorAll('.sr-only')) sr.remove();
      return copy.textContent;
    });
    expect(text).toContain('7일 연속으로 하면 받아요');
    for (const word of ['잠김', '자물쇠', '가격', '부모님과 함께', '못 받']) expect(text).not.toContain(word);
    // A price ("1,000원", "500 원"). A bare "원" is no price: pack hints say "정원 친구들", "동물원 친구들".
    expect(text).not.toMatch(/\d\s*원/);
    await expect(page.locator('.sticker-book [data-icon="lock"], .book .icon--lock')).toHaveCount(0);
  });

  test('big view: owned sticker with cheer and day; empty slot with the hint; closes by scrim, swipe, button and Esc, focus returns', async ({ page }) => {
    await seedProgress(page, '3-4', { stickers: { 'streak-3': '2026-11-22' } });
    await page.goto('/stickers');
    await waitForEntrance(page);
    const detail = page.getByTestId('sticker-detail');

    await cell(page, 'streak-3').click();
    await expect(detail).toHaveAttribute('data-owned', 'true');
    await expect(detail).toHaveAttribute('role', 'dialog');
    await expect(detail.getByRole('heading')).toHaveText('불꽃');
    await expect(page.getByTestId('sticker-detail-condition')).toHaveText('3일 연속이야, 멋져!');
    await expect(page.getByTestId('sticker-detail-day')).toHaveText('11월 22일에 받았어요');
    await expect(detail.getByRole('button', { name: '닫기' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(detail).toHaveCount(0);
    await expect(cell(page, 'streak-3')).toBeFocused();

    await cell(page, 'stars-30').click();
    await expect(detail).toHaveAttribute('data-owned', 'false');
    await expect(page.getByTestId('sticker-detail-condition')).toHaveText('별을 30개 모으면 받아요');
    await expect(page.getByTestId('sticker-detail-day')).toHaveCount(0);
    await waitForSettled(detail);
    await page.getByTestId('sticker-detail-scrim').click({ position: { x: 20, y: 20 } });
    await expect(detail).toHaveCount(0);

    await cell(page, 'perfect').click();
    await waitForSettled(detail);
    await detail.getByRole('button', { name: '닫기' }).click();
    await expect(detail).toHaveCount(0);

    await cell(page, 'pack-places').click(); // the free pack of grade 4: an empty slot of the own grade
    await waitForSettled(detail);
    const box = await detail.boundingBox();
    if (!box) throw new Error('no sheet');
    await page.mouse.move(box.x + box.width / 2, box.y + 40);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2, box.y + 120, { steps: 6 });
    await page.mouse.move(box.x + box.width / 2, box.y + 220, { steps: 6 });
    await page.mouse.up();
    await expect(detail).toHaveCount(0);
  });

  test('big view: the scrim covers the mute button; no focus or tap reaches it while open, and it is back after closing', async ({ page }) => {
    await seedProgress(page, '3-4', { stickers: { 'streak-3': '2026-11-22' } });
    await page.goto('/stickers');
    await waitForEntrance(page);
    const detail = page.getByTestId('sticker-detail');
    await cell(page, 'streak-3').click();
    await waitForSettled(detail);
    const mute = await page.getByTestId('mute-button').boundingBox();
    expect(mute).not.toBeNull();
    const point: [number, number] = [(mute?.x ?? 0) + (mute?.width ?? 0) / 2, (mute?.y ?? 0) + (mute?.height ?? 0) / 2];
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-testid'), point);
    expect(hit).toBe('sticker-detail-scrim');
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).not.toBe('mute-button');
    }
    await page.keyboard.press('Escape');
    await expect(detail).toHaveCount(0);
    const after = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid'), point);
    expect(after).toBe('mute-button');
  });

  test('"새" dots: one per unseen sticker; opening its big view removes it (saved); home dot goes with the last one', async ({ page }) => {
    await seedProgress(page, '3-4', {
      stars: 12,
      stickers: { 'first-game': '2026-11-22', 'stars-10': '2026-11-22', 'streak-3': '2026-11-01' },
      unseen: ['first-game', 'stars-10'],
    });
    await page.goto('/home');
    const homeButton = page.getByTestId('sticker-book-button');
    await expect(homeButton).toHaveAttribute('aria-label', '스티커 도감, 새 스티커 있음');
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(1);
    await homeButton.click();
    await expect(page.getByTestId('sticker-book')).toBeVisible();
    await expect(page.getByTestId('sticker-new-dot')).toHaveCount(2);
    await expect(cell(page, 'first-game')).toHaveAccessibleName(/^새싹 스티커.*, 새로 받음$/);
    // entering alone keeps the dots
    await page.reload();
    await expect(page.getByTestId('sticker-new-dot')).toHaveCount(2);

    await cell(page, 'first-game').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sticker-new-dot')).toHaveCount(1);
    await expect(cell(page, 'first-game')).toHaveAttribute('data-new', 'false');
    expect((await progress(page))?.unseen).toEqual(['stars-10']);
    await page.getByTestId('book-back').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(1);

    await page.getByTestId('sticker-book-button').click();
    await cell(page, 'stars-10').click();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sticker-new-dot')).toHaveCount(0);
    await page.getByTestId('book-back').click();
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(0);
    await expect(page.getByTestId('sticker-book-button')).toHaveAttribute('aria-label', '스티커 도감');
  });

  test('broken or unknown sticker data: the app keeps going and the book opens', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      [progressKey]: JSON.stringify({ v: 1, stars: 5, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {}, stickers: { 'first-game': 'not a day' } }),
    });
    await page.goto('/stickers');
    await expect(page.getByTestId('sticker-cell')).toHaveCount(shown('3-4').length);
    await expect(page.getByTestId('sticker-progress')).toContainText(`0 / ${String(shown('3-4').length)}`);

    await page.evaluate(
      ([k, v]) => { localStorage.setItem(k, v); },
      [progressKey, progressJson({ stickers: { 'first-game': '2026-11-20', 'old-gone-1': '2026-11-20' }, unseen: ['old-gone-1'] })] as const,
    );
    await page.reload();
    await expect(page.getByTestId('sticker-progress')).toContainText(`1 / ${String(shown('3-4', ['first-game']).length)}`);
    await expect(page.getByTestId('sticker-new-dot')).toHaveCount(0);
    await page.goto('/home');
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(0);
  });

  test('"도감에서 보기" goes to the book with the new cell marked; back goes home, never to the result', async ({ page }) => {
    await seedProgress(page, '3-4', null);
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    await page.getByTestId('sticker-reward-book').click();
    await expect(page).toHaveURL(/\/stickers$/);
    await expect(cell(page, 'first-game')).toHaveAttribute('data-new', 'true');
    await page.getByTestId('book-back').click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(1);
  });

  test('an empty book is a valid screen: 0 / total, all silhouettes, no home dot', async ({ page }) => {
    await seedProgress(page, '5-6', null);
    await page.goto('/home');
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(0);
    await page.getByTestId('sticker-book-button').click();
    await expect(page.getByTestId('sticker-progress')).toContainText(`0 / ${String(shown('5-6').length)}`);
    await expect(page.locator('[data-testid="sticker-cell"][data-owned="false"]')).toHaveCount(shown('5-6').length);
  });

  test('profiles never mix: another profile id has its own stickers', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      'hanpan:v1:progress:someone-else': progressJson({ stickers: owning(ALL), unseen: ['first-game'] }),
    });
    await page.goto('/stickers');
    await expect(page.getByTestId('sticker-progress')).toContainText(`0 / ${String(shown('3-4').length)}`);
    await page.goto('/home');
    await expect(page.getByTestId('sticker-book-dot')).toHaveCount(0);
  });
});

test.describe('grade bands', () => {
  test('1~2학년: icon buttons only in the overlay, a name only; book has no dates and one-word hints', async ({ page }) => {
    await seedProgress(page, '1-2', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-food', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    await expect(page.getByTestId('sticker-reward-name')).toHaveText('불꽃');
    await expect(page.getByTestId('sticker-reward-cheer')).toHaveCount(0);
    const book = page.getByTestId('sticker-reward-book');
    await expect(book).toHaveAttribute('aria-label', '도감에서 보기');
    expect((await book.innerText()).trim()).toBe('');
    expect((await page.getByTestId('sticker-reward-close').innerText()).trim()).toBe('');
    const size = await book.boundingBox();
    expect(size?.width).toBeGreaterThanOrEqual(64);
    expect(size?.height).toBeGreaterThanOrEqual(64);
    await expectTouchTargets(page);
    await book.click();
    await expect(page.getByTestId('sticker-book')).toBeVisible();
    await expect(cell(page, 'streak-3')).not.toContainText('11월');
    await expect(cell(page, 'streak-7').locator('.book-cell-hint')).toHaveText('7일');
    await expect(cell(page, 'streak-7')).toHaveAccessibleName(/^7일 연속으로 하면 받아요, 받기 전$/);
    await expect(cell(page, 'first-game').locator('.book-cell-text')).toHaveText('새싹 스티커');
    await expect(cell(page, 'first-game').locator('.book-cell-day')).toHaveCount(0);
    await cell(page, 'streak-3').click();
    await expect(page.getByTestId('sticker-detail-day')).toHaveCount(0);
    await expect(page.getByTestId('sticker-detail').getByRole('button', { name: '닫기' })).toBeVisible();
  });

  test('3~4학년: name + cheer + two worded buttons (64px main, 56px second)', async ({ page }) => {
    await seedProgress(page, '3-4', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-places', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    await expect(page.getByTestId('sticker-reward-book')).toHaveText('도감에서 보기');
    await expect(page.getByTestId('sticker-reward-close')).toHaveText('계속하기');
    expect((await page.getByTestId('sticker-reward-book').boundingBox())?.height).toBeGreaterThanOrEqual(64);
    expect((await page.getByTestId('sticker-reward-close').boundingBox())?.height).toBeGreaterThanOrEqual(56);
    await expect(page.locator('.sticker-reward-glow--spin')).toHaveCount(1);
  });

  test('5~6학년: badge cards with almost no tilt, still light, fewer confetti pieces', async ({ page }) => {
    await seedProgress(page, '5-6', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-nature', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toBeVisible({ timeout: 5000 });
    await expect(page.getByTestId('sticker-confetti').locator('.confetti-piece')).toHaveCount(12);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done');
    await expect(page.locator('.sticker-reward-glow--spin')).toHaveCount(0);
    await expect(page.locator('.sticker-reward .sticker-art--badge')).toHaveCount(1);
    await page.getByTestId('sticker-reward-book').click();
    await expect(page.locator('.book .sticker-art--badge')).toHaveCount(shown('5-6').length);
    const tilts = await page.locator('.book .sticker-plate[data-owned="true"]').evaluateAll((els) =>
      els.map((e) => Math.abs((Math.atan2(new DOMMatrixReadOnly(getComputedStyle(e).transform).b, new DOMMatrixReadOnly(getComputedStyle(e).transform).a) * 180) / Math.PI)),
    );
    for (const t of tilts) expect(t).toBeLessThanOrEqual(2.01);
    await expect(cell(page, 'streak-3')).toContainText('11월 22일');
  });
});

test.describe('layout and accessibility', () => {
  for (const band of ['1-2', '3-4', '5-6'] as const) {
    test(`${band}: book, big view, overlay and home: no horizontal scroll, 56px targets, axe clean`, async ({ page }) => {
      test.slow(); // a round plus four screens with axe
      await seedProgress(page, band, { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', PACK[band], 'perfect']), unseen: ['first-game'] });
      await page.goto('/home');
      await waitForEntrance(page);
      // the sticker button sits at the right of the top row, left of the mute button, without growing the row
      const button = await page.getByTestId('sticker-book-button').boundingBox();
      const mute = await page.getByTestId('mute-button').boundingBox();
      expect(button?.width).toBeGreaterThanOrEqual(56);
      expect(button?.height).toBeGreaterThanOrEqual(56);
      if (button && mute && (page.viewportSize()?.width ?? 0) < 600) {
        expect(button.x + button.width).toBeLessThanOrEqual(mute.x);
        expect(mute.x - (button.x + button.width)).toBeLessThanOrEqual(16);
        expect(Math.abs(button.y - mute.y)).toBeLessThanOrEqual(16);
      }
      const cta = await page.getByTestId('today-button').boundingBox();
      expect((cta?.y ?? 0) + (cta?.height ?? 0)).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
      await waitForSettled(page.getByTestId('sticker-book-button'));
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);

      await finishRound(page);
      await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
      await waitForSettled(page.getByTestId('sticker-reward-book'));
      await expectRewardMascotClear(page);
      await expectNoHorizontalScroll(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      await page.getByTestId('sticker-reward-book').click();

      await expect(page.getByTestId('sticker-book')).toBeVisible();
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('sticker-grid'));
      await expectNoHorizontalScroll(page);
      await expectTouchTargets(page);
      const width = page.viewportSize()?.width ?? 0;
      const columns = await page.getByTestId('sticker-grid').evaluate((el) => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      expect(columns).toBe(width < 600 ? 3 : 4);
      await expectNoSeriousA11yViolations(page);

      await cell(page, 'streak-3').click();
      await waitForSettled(page.getByTestId('sticker-detail'));
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
    });
  }
});

test.describe('muted', () => {
  test('no sticker sound while muted', async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __notes: number[] };
      w.__notes = [];
      const original = AudioParam.prototype.setValueAtTime; // eslint-disable-line @typescript-eslint/unbound-method
      AudioParam.prototype.setValueAtTime = function setValueAtTime(this: AudioParam, value: number, time: number) {
        w.__notes.push(value);
        return original.call(this, value, time);
      };
    });
    await seedProgress(page, '3-4', null, { 'hanpan:muted': '1' });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done', { timeout: 5000 });
    await page.waitForTimeout(400);
    expect(await page.evaluate(() => (window as unknown as { __notes: number[] }).__notes.filter((n) => n === 1319))).toEqual([]);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the overlay fades straight into its final state: no confetti, no spin, no breathing; the book does not animate', async ({ page }) => {
    await seedProgress(page, '3-4', { stars: 2, lastDay: '2026-11-21', streak: 2, stickers: owning(['first-game', 'pack-places', 'perfect']) });
    await page.goto('/home');
    await finishRound(page);
    await expect(overlay(page)).toBeVisible({ timeout: 2000 });
    await expect(overlay(page)).toHaveAttribute('data-phase', 'done');
    await expect(page.getByTestId('sticker-confetti')).toHaveCount(0);
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    await expect(page.locator('.sticker-reward-glow--spin, .sticker-reward-breathe')).toHaveCount(0);
    await expect(page.getByTestId('sticker-reward-book')).toBeVisible();
    await waitForSettled(page.getByTestId('sticker-reward-book'));
    await expectNoSeriousA11yViolations(page);
    await page.getByTestId('sticker-reward-book').click();
    await expect(page.getByTestId('sticker-book')).toBeVisible();
    const running = await page.getByTestId('sticker-book').evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === 'running').length);
    expect(running).toBe(0);
    await expect(page.locator('.book-cell-breathe')).toHaveCount(0);
  });
});

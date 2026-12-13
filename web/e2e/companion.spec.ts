import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PARENT_KEY, PIN, PROFILE_ID, PROFILE_KEY, fakeSpeech, parentJson, profileJson, progressKey, seed, stored, tapDigits, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations } from './helpers';

/**
 * Companion dog (T174 + T174a). Elementary profiles never see it anywhere (home, room, closet, sticker book, parent report,
 * storage, caches); middle/high/adult see it by level: 5 first visit, 10 bed, 15 beside Mongle. Production build, 390x844 and 820x1180.
 */
const shots = process.env.COMPANION_SHOTS_DIR ?? '';
const teen = (ageBand: 'middle' | 'high' | 'adult') =>
  JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname: '하늘', ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });
const progressJson = (stars: number, extra: Record<string, unknown> = {}) =>
  JSON.stringify({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...extra });
const bodyText = (page: Page) => page.locator('body').innerText();
const items = async (page: Page) => (await stored<{ items?: Record<string, string> }>(page, progressKey))?.items ?? {};

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function openRoom(page: Page, profile: string, stars: number): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profile, [progressKey]: progressJson(stars) });
  await page.goto('/room');
  await expect(page.getByTestId('room')).toBeVisible();
  await waitForSettled(page.getByTestId('room-box'));
}

test.describe('T174a elementary never sees the companion', () => {
  for (const grade of [1, 3, 6] as const) {
    test(`grade ${String(grade)} with 5000 stars: no companion on any screen, storage or cache`, async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson(grade), [progressKey]: progressJson(5000), [PARENT_KEY]: await parentJson() });
      for (const path of ['/home', '/room', '/closet', '/stickers']) {
        await page.goto(path);
        await expect(page.locator('main').first()).toBeVisible();
        await page.waitForTimeout(2200); // longer than the whole visit scene
        expect(await bodyText(page), path).not.toContain('단짝');
        await expect(page.getByTestId('room-companion')).toHaveCount(0);
        await expect(page.getByTestId('companion-visit')).toHaveCount(0);
        await expect(page.getByTestId('companion-says')).toHaveCount(0);
        await expect(page.getByTestId('companion-panel')).toHaveCount(0);
        await expect(page.locator('.companion')).toHaveCount(0);
        await expect(page.locator('[aria-label*="단짝"], [alt*="단짝"], [title*="단짝"]')).toHaveCount(0);
      }
      // reward / item list (closet) and the parent report
      await page.goto('/home');
      await page.getByTestId('parent-entry').click();
      await waitForSettled(page.getByTestId('parent-gate'));
      await tapDigits(page, PIN);
      await page.getByTestId('gate-submit').click();
      await expect(page).toHaveURL(/\/parent$/);
      expect(await bodyText(page)).not.toContain('단짝');
      await expect(page.locator('[aria-label*="단짝"]')).toHaveCount(0);
      expect(Object.keys(await items(page)).filter((id) => id.startsWith('pal-'))).toEqual([]);
      const outfit = (await stored<{ outfit?: Record<string, string> }>(page, progressKey))?.outfit ?? {};
      expect(Object.keys(outfit).filter((k) => k.startsWith('pal'))).toEqual([]);
      const cache = await page.evaluate(async () => ({
        names: await caches.keys(),
        workers: (await navigator.serviceWorker.getRegistrations()).length,
      }));
      expect(cache).toEqual({ names: [], workers: 0 });
    });
  }
});

test.describe('T174 teen profiles: before and after unlock', () => {
  test('level 4 (99 stars): no visit, no companion', async ({ page }) => {
    await openRoom(page, teen('middle'), 99);
    await page.waitForTimeout(2200);
    await expect(page.getByTestId('companion-visit')).toHaveCount(0);
    await expect(page.getByTestId('room-companion')).toHaveCount(0);
    expect(await items(page)).toEqual({});
  });

  test('level 5 (100 stars): the visit looks right at its last beat (clock held), passes axe', async ({ page }) => {
    await page.clock.install();
    await seed(page, { [PROFILE_KEY]: teen('high'), [progressKey]: progressJson(100) });
    await page.goto('/room');
    const visit = page.getByTestId('companion-visit');
    await expect(visit).toBeVisible();
    await page.clock.runFor(1500);
    await expect(visit.locator('[data-expression="cheer"]')).toBeVisible();
    await expect(visit).toHaveAttribute('aria-label', '단짝 강아지가 놀러 왔어요!');
    if (shots) {
      mkdirSync(shots, { recursive: true });
      await page.screenshot({ path: `${shots}/visit-${String(page.viewportSize()?.width)}.png` });
    }
    await expectNoSeriousA11yViolations(page);
  });

  test('level 5 (100 stars): a tap skips the visit once, the dog stays for now and the visit is stored', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: teen('high'), [progressKey]: progressJson(100) });
    await page.goto('/room');
    const visit = page.getByTestId('companion-visit');
    await page.getByTestId('companion-visit-skip').click();
    await expect(visit).toHaveCount(0);
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-spot', 'beside');
    expect(await items(page)).toEqual({ 'pal-invite-card': '2026-11-22', 'pal-visit': '2026-11-22' });
    await expectNoHorizontalScroll(page);
    await page.reload();
    await expect(page.getByTestId('room')).toBeVisible();
    await page.waitForTimeout(2200);
    await expect(page.getByTestId('companion-visit')).toHaveCount(0);
  });

  test('the visit ends by itself within two seconds without a tap', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: teen('adult'), [progressKey]: progressJson(100) });
    await page.goto('/room');
    await expect(page.getByTestId('companion-visit')).toBeVisible();
    await expect(page.getByTestId('companion-visit')).toHaveCount(0, { timeout: 2600 });
    expect(Object.keys(await items(page)).sort()).toEqual(['pal-invite-card', 'pal-visit']);
  });

  test('reduced motion: the visit still shows, with no knock sliding, and ends', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await seed(page, { [PROFILE_KEY]: teen('middle'), [progressKey]: progressJson(100) });
    await page.goto('/room');
    await expect(page.getByTestId('companion-visit')).toBeVisible();
    await expect(page.getByTestId('companion-visit')).toHaveCount(0, { timeout: 2600 });
  });

  test('level 10 (450 stars) after the visit: the dog naps on its bed spot', async ({ page }) => {
    await openRoom(page, teen('middle'), 450);
    await page.getByTestId('companion-visit-skip').click();
    await page.reload();
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-spot', 'bed');
    await expectNoSeriousA11yViolations(page);
    if (shots) await page.screenshot({ path: `${shots}/bed-${String(page.viewportSize()?.width)}.png` });
  });

  test('level 15 (1050 stars): the dog lives beside Mongle; items are not touched', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: teen('high'), [progressKey]: progressJson(1050, { items: { 'pal-invite-card': '2026-11-01' } }) });
    await page.goto('/room');
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.getByTestId('companion-visit')).toHaveCount(0);
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-spot', 'beside');
    // the first-visit day is never overwritten; the gifts of levels 8 and 15 arrive, the daily marker does not (level 15 has a spot)
    const stored15 = await items(page);
    expect(stored15['pal-invite-card']).toBe('2026-11-01');
    expect(Object.keys(stored15).sort()).toEqual(['pal-ball', 'pal-cushion', 'pal-hat', 'pal-invite-card', 'pal-scarf']);
    const dog = await page.getByTestId('room-companion').boundingBox();
    const mongle = await page.getByTestId('room-mongle').boundingBox();
    expect(dog && mongle && dog.x >= mongle.x + mongle.width / 2).toBe(true);
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalScroll(page);
    if (shots) await page.screenshot({ path: `${shots}/room-${String(page.viewportSize()?.width)}.png` });
  });

  test('the room never shows romance words', async ({ page }) => {
    await openRoom(page, teen('adult'), 1900);
    const text = await bodyText(page);
    for (const word of ['여자'+'친구', '연애', '하트', '신혼']) expect(text).not.toContain(word);
  });
});

const EVEN_DAY = new Date('2026-11-23T03:00:00Z'); // KST day index even: a visit day
const ODD_DAY = new Date('2026-11-24T03:00:00Z');
const visited = (extra: Record<string, string> = {}) => ({ items: { 'pal-invite-card': '2026-11-01', ...extra } });

test.describe('ADR 0023 follow-up: daily visit, gifts, dress-up, lines', () => {
  test('level 7: visits on an even day, stays in the room that day and is not asked again on reload', async ({ page }) => {
    await setFixedTime(page, EVEN_DAY);
    await seed(page, { [PROFILE_KEY]: teen('middle'), [progressKey]: progressJson(210, visited({ 'pal-visit': '2026-11-21' })) });
    await page.goto('/room');
    await expect(page.getByTestId('companion-visit')).toBeVisible();
    await expect(page.getByTestId('companion-says')).toBeVisible();
    await page.getByTestId('companion-visit-skip').click();
    await expect(page.getByTestId('companion-visit')).toHaveCount(0);
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-spot', 'beside');
    expect((await items(page))['pal-visit']).toBe('2026-11-23');
    expect((await items(page))['pal-invite-card']).toBe('2026-11-01');
    await page.reload();
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.getByTestId('companion-visit')).toHaveCount(0);
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-spot', 'beside');
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalScroll(page);
    if (shots) await page.screenshot({ path: `${shots}/level7-visit-${String(page.viewportSize()?.width)}.png` });
  });

  test('level 7 on an odd day: no visit and the dog is not in the room', async ({ page }) => {
    await setFixedTime(page, ODD_DAY);
    await seed(page, { [PROFILE_KEY]: teen('middle'), [progressKey]: progressJson(210, visited({ 'pal-visit': '2026-11-21' })) });
    await page.goto('/room');
    await expect(page.getByTestId('room')).toBeVisible();
    await page.waitForTimeout(2200);
    await expect(page.getByTestId('companion-visit')).toHaveCount(0);
    await expect(page.getByTestId('room-companion')).toHaveCount(0);
  });

  test('level 15: three dress-up slots, choice survives a reload, a gift line can be spoken', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: teen('high'), [progressKey]: progressJson(1050, visited()) });
    await page.goto('/room');
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.getByTestId('companion-gifts')).toBeVisible();
    for (const slot of ['head', 'neck', 'hand']) await page.getByTestId(`companion-slot-${slot}`).click();
    await expect(page.getByTestId('companion-slot-head')).toHaveAttribute('aria-pressed', 'true');
    const outfit = (await stored<{ outfit?: Record<string, string> }>(page, progressKey))?.outfit;
    expect(outfit).toEqual({ palHead: 'pal-hat', palNeck: 'pal-scarf', palHand: 'pal-ball' });
    await page.reload();
    await expect(page.getByTestId('room')).toBeVisible();
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.getByTestId('companion-slot-neck')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.room-companion-wear')).toHaveCount(3);
    await page.getByTestId('companion-says-play').click();
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalScroll(page);
    if (shots) await page.screenshot({ path: `${shots}/dressup-${String(page.viewportSize()?.width)}.png`, fullPage: true });
  });

  test('level 10 at night: the dog on the bed is sleepy', async ({ page }) => {
    await setFixedTime(page, new Date('2026-11-22T14:00:00Z')); // 23:00 KST
    await seed(page, { [PROFILE_KEY]: teen('middle'), [progressKey]: progressJson(450, visited({ 'pal-visit': '2026-11-22' })) });
    await page.goto('/room');
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.getByTestId('room-companion')).toHaveAttribute('data-expression', 'sleepy');
    await expectNoSeriousA11yViolations(page);
    if (shots) await page.screenshot({ path: `${shots}/bed-night-${String(page.viewportSize()?.width)}.png` });
  });

  test('level 8 gift (cushion) shows in the gift list; streak line on the home screen', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: teen('adult'),
      [progressKey]: progressJson(500, { ...visited({ 'pal-visit': '2026-11-22' }), attendance: { lastDay: '2026-11-22', streak: 4, best: 4 } }),
    });
    await page.goto('/room');
    await waitForSettled(page.getByTestId('room-box'));
    await expect(page.locator('[data-gift-id="pal-cushion"]')).toBeVisible();
    await page.goto('/home');
    await expect(page.getByTestId('teen-streak')).toBeVisible();
    await expect(page.locator('[data-line-id^="cmp-"]')).toBeVisible();
  });
});

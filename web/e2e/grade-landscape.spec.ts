import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, profileJsonV1, seed, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * T87 on wide landscape screens (grade-screens.md 1·3·4절), 1280×800: setup fits without scrolling with six buttons, the
 * sheet is a centred 480px dialog, the question is a centred dialog. Runs in the tablet-landscape project.
 */
test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

const sheet = (page: Page) => page.getByTestId('grade-sheet');

test('setup: six buttons 2 x 3, the start button is on the first screen, page does not scroll', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await waitForEntrance(page);
  await expect(page.getByRole('radio')).toHaveCount(6);
  const radios = await page.getByRole('radio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }));
  expect(new Set(radios.map((r) => Math.round(r.y))).size).toBe(3);
  for (const r of radios) expect(r.height).toBeGreaterThanOrEqual(55.5);
  await page.getByLabel('별명').fill('가나다라마바사아자');
  const start = await page.getByRole('button', { name: '시작하기!' }).boundingBox();
  const viewport = page.viewportSize();
  if (!start || !viewport) throw new Error('no layout');
  expect(start.y + start.height).toBeLessThanOrEqual(viewport.height);
  await expectNoHorizontalScroll(page);
  await expectNoSeriousA11yViolations(page);
});

test('home: the chip sits under the nickname in the left column and clear of the corner buttons', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileJson(3, '여덟글자별명이') });
  await page.goto('/home');
  await waitForEntrance(page);
  const chip = await page.getByTestId('grade-chip').boundingBox();
  const name = await page.getByRole('heading', { level: 1 }).boundingBox();
  const book = await page.getByTestId('sticker-book-button').boundingBox();
  const mute = await page.getByTestId('mute-button').boundingBox();
  if (!chip || !name || !book || !mute) throw new Error('no layout');
  expect(chip.y).toBeGreaterThanOrEqual(name.y + name.height - 12);
  const apart = (a: typeof chip, b: typeof chip) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
  expect(apart(chip, book)).toBe(true);
  expect(apart(chip, mute)).toBe(true);
  await expectTouchTargets(page);
});

test('the sheet is a centred 480px dialog with a 2 x 3 grid that fits 800px', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileJson(3) });
  await page.goto('/home');
  await waitForEntrance(page);
  await page.getByTestId('grade-chip').click();
  await expect(sheet(page)).toBeVisible();
  await waitForSettled(sheet(page));
  const box = await sheet(page).boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('no layout');
  expect(box.width).toBeCloseTo(480, 0);
  expect(box.x + box.width / 2).toBeCloseTo(viewport.width / 2, 0);
  expect(box.y).toBeGreaterThan(0);
  expect(box.y + box.height).toBeLessThan(viewport.height);
  const radios = await page.getByTestId('grade-sheet').getByRole('radio').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().y)));
  expect(new Set(radios).size).toBe(3);
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
});

test('the question is a centred dialog and the chip behind it is ringed', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileJsonV1('1-2') });
  await page.goto('/home');
  const confirm = page.getByTestId('grade-confirm');
  await expect(confirm).toBeVisible({ timeout: 5000 });
  await waitForSettled(confirm);
  const box = await confirm.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('no layout');
  expect(box.width).toBeLessThanOrEqual(400.5);
  expect(box.x + box.width / 2).toBeCloseTo(viewport.width / 2, 0);
  expect(box.y + box.height / 2).toBeCloseTo(viewport.height / 2, 0);
  await expect(page.getByTestId('grade-chip')).toHaveAttribute('data-highlight', 'true');
  await expectNoSeriousA11yViolations(page);
});

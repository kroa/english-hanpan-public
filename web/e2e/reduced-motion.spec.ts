import { expect, openShowcase, scaleOf, test, touchHold, translateYOf } from './fixtures';

test.use({ reducedMotion: 'reduce' });

test.beforeEach(async ({ page }) => {
  await openShowcase(page);
});

test('mascot idle loop is off', async ({ page }) => {
  const names = await page
    .locator('.mascot .mascot-body, .mascot .mascot-eyes')
    .evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
  expect(names.length).toBe(12);
  expect(new Set(names)).toEqual(new Set(['none']));
});

test('buttons do not bounce but still work', async ({ page }) => {
  const button = page.getByRole('button', { name: '시작하기' });
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error('button not visible');
  const release = await touchHold(page, box);
  await expect(button).toHaveAttribute('data-pressed', 'true');
  await page.waitForTimeout(100);
  expect(await scaleOf(page, '.btn--primary')).toBeCloseTo(1, 3);
  expect(await translateYOf(page, '.btn--primary')).toBeCloseTo(0, 3);
  await release();
  await expect(page.getByTestId('press-count')).toHaveText('1');
});

test('icon buttons do not squish but still work', async ({ page }) => {
  const button = page.getByRole('button', { name: '힌트' });
  await button.scrollIntoViewIfNeeded();
  const box = await button.boundingBox();
  if (!box) throw new Error('button not visible');
  const release = await touchHold(page, box);
  await expect(button).toHaveAttribute('data-pressed', 'true');
  await page.waitForTimeout(100);
  expect(await button.evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
  await release();
  await expect(page.getByTestId('last-icon')).toHaveText('힌트');
});

test('star is awarded without the flying effect', async ({ page }) => {
  await page.getByRole('button', { name: '별 받기' }).click();
  await expect(page.getByTestId('star-score')).toHaveText('1');
  await expect(page.getByTestId('flying-star')).toHaveCount(0);
});

test('wrong card does not sway', async ({ page }) => {
  const retry = page.getByRole('button', { name: /^sun/ });
  await retry.click();
  const swaying = await retry.evaluate((el) => el.getAnimations().length);
  expect(swaying).toBe(0);
});

test('reward popup has no confetti, still closes on tap and by itself', async ({ page }) => {
  const open = page.getByRole('button', { name: '보상 팝업 열기' });
  await open.click();
  const dialog = page.getByRole('dialog', { name: '참 잘했어요!' });
  await expect(dialog).toBeVisible();
  await expect(page.getByTestId('confetti')).toHaveCount(0);
  await page.getByRole('button', { name: '탭하면 닫혀요' }).click();
  await expect(dialog).toBeHidden({ timeout: 400 });

  await open.click();
  await expect(dialog).toBeVisible();
  await expect(dialog).toBeHidden({ timeout: 2000 });
});

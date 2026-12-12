import { mkdirSync } from 'node:fs';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PARENT_KEY, PROFILE_ID, PROFILE_KEY, fakeSpeech, parentJson, progressKey, seed } from './game';

/** T166b screenshots: setup with the age buttons, the dashboard home of 중학 and 성인, and the parent band picker. */
const dir = process.env.AGEBAND_SHOTS_DIR ?? new URL('../../docs/design/screens-ageband/', import.meta.url).pathname;
const v3 = (ageBand: string) => JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname: '하늘', ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });
const PROGRESS = JSON.stringify({ v: 1, stars: 42, attendance: { lastDay: '2026-11-22', streak: 4, best: 6 }, words: { a: { c: 0, w: 2, last: '2026-11-22' }, b: { c: 1, w: 1, last: '2026-11-22' } }, days: { '2026-11-22': { plays: 1, stars: 2, correct: 5, total: 6 } }, stickers: {} });

test('ageband screens', async ({ page }, testInfo) => {
  mkdirSync(dir, { recursive: true });
  const label = testInfo.project.name;
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
  await page.goto('/');
  await waitForEntrance(page);
  await page.getByLabel('별명').fill('하늘');
  await page.screenshot({ path: `${dir}/setup-elem-${label}.png`, animations: 'disabled' });
  await page.getByTestId('band-picker').getByRole('button', { name: '중학' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${dir}/setup-middle-${label}.png`, animations: 'disabled' });
  for (const band of ['middle', 'adult']) {
    await page.evaluate(([a, b, c, d, e, f]) => { localStorage.setItem(a, b); localStorage.setItem(c, d); localStorage.setItem(e, f); }, [PROFILE_KEY, v3(band), progressKey, PROGRESS, PARENT_KEY, await parentJson()] as const);
    await page.goto('/home');
    await expect(page.getByTestId('teen-home')).toBeVisible();
    await waitForEntrance(page);
    await page.screenshot({ path: `${dir}/home-${band}-${label}.png`, animations: 'disabled' });
    await page.screenshot({ path: `${dir}/home-${band}-full-${label}.png`, fullPage: true, animations: 'disabled' });
  }
  await seed(page, {});
});

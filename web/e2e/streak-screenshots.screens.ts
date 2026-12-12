import { mkdirSync } from 'node:fs';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, tapToday, waitForSettled } from './game';

/**
 * Streak screenshots (streak-screens.md 7절): home with 0 days / 7 days / open today per grade, and the result chip at its
 * final state. Written to STREAK_SHOTS_DIR (default test-results/streak-shots).
 */
const dir = process.env.STREAK_SHOTS_DIR ?? new URL('../../test-results/streak-shots/', import.meta.url).pathname;
const progress = (lastDay: string | null, streak: number, best: number) =>
  JSON.stringify({ v: 1, stars: 12, attendance: { lastDay, streak, best }, words: {}, days: {} });

for (const grade of ['1-2', '3-4', '5-6'] as const) {
  test(`streak home screenshots ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    await fakeSpeech(page);
    await setFixedTime(page, NOON);
    const states = [
      ['0days', progress(null, 0, 0)],
      ['open3', progress('2026-11-21', 3, 5)],
      ['7days', progress('2026-11-22', 7, 12)],
    ] as const;
    for (const [name, json] of states) {
      await page.goto('/home');
      await page.evaluate(
        ([k, v, p]) => {
          localStorage.setItem(k, v);
          localStorage.setItem(`hanpan:v1:progress:e2e-1`, p);
        },
        [PROFILE_KEY, profileJson(grade), json] as const,
      );
      await page.reload();
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('streak-panel'));
      await page.screenshot({ path: `${dir}/home-${name}-${grade}-${testInfo.project.name}.png`, animations: 'disabled' });
    }
  });

  test(`streak result screenshot ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    await fakeSpeech(page);
    await setFixedTime(page, NOON);
    await seed(page, { [PROFILE_KEY]: profileJson(grade), [progressKey]: progress('2026-11-21', 2, 2) });
    await page.goto('/home');
    await tapToday(page);
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    await playRound(page, Array.from({ length: count }, () => 'right' as const));
    await expect(page.getByTestId('streak-chip')).toHaveAttribute('data-phase', 'done');
    await waitForSettled(page.getByTestId('result-screen'));
    await page.screenshot({ path: `${dir}/result-chip-${grade}-${testInfo.project.name}.png`, animations: 'disabled' });
  });
}

import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, seed, startRound } from './game';

/**
 * Content v3 word packs (2026-12): a picture round (듣고 그림 고르기) played to the result screen on two sample packs,
 * on the limits-OFF build (mobile 390x844 and tablet 820x1180 come from the project list).
 */
test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

/** Choices per question by grade (game.spec.ts C1·C2): 3~4학년 4 pictures, 5~6학년 5 pictures. */
for (const [packId, grade, choices] of [
  ['g3-zoo', 3, 4],
  ['g6-sea', 6, 5],
] as const) {
  test(`${packId}: a picture round from start to the result screen`, async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(grade) });
    await page.goto(`/play/listen/${packId}`);
    await startRound(page);
    const questions = await page.locator('[data-dot]').count();
    expect(questions).toBeGreaterThanOrEqual(8);
    await expect(page.getByTestId('choice')).toHaveCount(choices);
    await playRound(page, Array<'right'>(questions).fill('right'));
    await expect(page.getByTestId('result-screen')).toBeVisible();
  });
}

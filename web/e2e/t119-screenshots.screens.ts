import { mkdirSync } from 'node:fs';
import { test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';

/** Screenshots for the design review of the home game tiles (T119): grade groups 1-2 and 5-6, both games, after the entrance settled. */
const dir = new URL('../../docs/design/screens-t119/', import.meta.url).pathname;

for (const band of ['1-2', '5-6'] as const) {
  test(`t119 home tiles ${band}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    await fakeSpeech(page);
    await setFixedTime(page, NOON);
    await seed(page, { [PROFILE_KEY]: profileJson(band) });
    await page.goto('/home');
    await waitForEntrance(page);
    await waitForSettled(page.getByTestId('game-chips'));
    await page.screenshot({ path: `${dir}/home-listen-${band}-${testInfo.project.name}.png`, animations: 'disabled' });
    await page.getByTestId('game-chip-spelling').click();
    await waitForSettled(page.getByTestId('game-chip-spelling'));
    await page.screenshot({ path: `${dir}/home-spelling-${band}-${testInfo.project.name}.png`, animations: 'disabled' });
  });
}

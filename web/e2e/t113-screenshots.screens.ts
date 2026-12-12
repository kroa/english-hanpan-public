import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, spoken, tapToday, waitForSettled } from './game';

/**
 * Screenshots for the design review of the spelling puzzle and the home game chips (T113): per grade group, at the project
 * size and at 1280x800, after the entrance has settled. T113_SHOTS_DIR picks the folder (default docs/design/screens-t113).
 */
const dir = process.env.T113_SHOTS_DIR ?? new URL('../../docs/design/screens-t113/', import.meta.url).pathname;
type Band = '1-2' | '3-4' | '5-6';

async function shot(page: Page, name: string, band: Band, size: string): Promise<void> {
  await page.screenshot({ path: `${dir}/${name}-${band}-${size}.png`, animations: 'disabled' });
}

const slots = (page: Page) => page.getByTestId('letter-slot');
async function remaining(page: Page): Promise<string[]> {
  const word = (await spoken(page)).at(-1)?.text ?? '';
  const states = await slots(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
  return Array.from(word).filter((_, i) => states[i] !== 'prefilled' && states[i] !== 'filled');
}
const tile = (page: Page, letter: string) => page.locator(`[data-testid="letter-tile"][data-letter="${letter}"]:not([data-state="used"])`).first();

for (const band of ['1-2', '3-4', '5-6'] as const) {
  for (const size of ['project', '1280x800'] as const) {
    test(`t113 spelling ${band} ${size}`, async ({ page }, testInfo) => {
      mkdirSync(dir, { recursive: true });
      const label = size === 'project' ? testInfo.project.name : size;
      if (size === '1280x800') await page.setViewportSize({ width: 1280, height: 800 });
      await fakeSpeech(page);
      await setFixedTime(page, NOON);
      await seed(page, { [PROFILE_KEY]: profileJson(band) });
      await page.goto('/home');
      await waitForEntrance(page);
      await waitForSettled(page.getByTestId('game-chips'));
      await page.getByTestId('game-chip-spelling').click();
      await waitForSettled(page.getByTestId('game-chip-spelling'));
      await shot(page, 'home-chips', band, label);

      await tapToday(page);
      await expect(page.getByTestId('start-round')).toBeVisible();
      await waitForSettled(page.getByTestId('start-round'));
      await shot(page, 'ready', band, label);
      await page.getByTestId('start-round').click();
      await expect(page.getByTestId('spelling-screen')).toHaveAttribute('data-phase', 'asking');
      // 5~6학년: show a long word (7+ letters) so the narrow slots are in the pictures
      for (let tries = 0; band === '5-6' && tries < 12 && ((await spoken(page)).at(-1)?.text.length ?? 0) < 7; tries += 1) {
        await page.reload();
        await page.getByTestId('start-round').click();
        await expect(page.getByTestId('spelling-screen')).toHaveAttribute('data-phase', 'asking');
      }
      const last = page.getByTestId('letter-tiles').locator('button').last();
      await waitForSettled(last);
      await waitForSettled(page.getByTestId('spelling-card'));
      await shot(page, 'question', band, label);

      // a wrong tile: lavender, the mascot says "다시 해보자"
      // grades 1 and 2 have no extra tiles: a word like "egg" can leave only right tiles, so start a new round until one differs
      const wrongTile = async () => {
        const need = (await remaining(page))[0];
        return page.locator(`[data-testid="letter-tile"]:not([data-letter="${need ?? ''}"]):not([data-state="used"])`).first();
      };
      for (let tries = 0; tries < 8 && (await (await wrongTile()).count()) === 0; tries += 1) {
        await page.reload();
        await page.getByTestId('start-round').click();
        await expect(page.getByTestId('spelling-screen')).toHaveAttribute('data-phase', 'asking');
        await waitForSettled(page.getByTestId('letter-tiles').locator('button').last());
      }
      const bad = await wrongTile();
      await bad.click();
      await expect(bad).toHaveAttribute('data-state', 'wrong');
      await page.waitForTimeout(150);
      await shot(page, 'wrong', band, label);
      await expect(bad).toHaveAttribute('data-state', 'idle', { timeout: 2000 });

      // a hint glow
      await page.getByTestId('hint-button').click();
      await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveCount(1);
      await page.waitForTimeout(1700);
      await shot(page, 'hint', band, label);

      // half way, then the whole word
      const letters = await remaining(page);
      await tile(page, letters[0] ?? '').click();
      await waitForSettled(page.getByTestId('letter-slots'));
      await shot(page, 'half', band, label);
      for (const letter of letters.slice(1)) await tile(page, letter).click();
      await expect(page.getByTestId('spelling-screen')).toHaveAttribute('data-phase', 'feedback');
      await page.waitForTimeout(450);
      await shot(page, 'right', band, label);
    });
  }
}

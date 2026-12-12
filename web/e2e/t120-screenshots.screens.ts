import { mkdirSync } from 'node:fs';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';
import { answer, choicesReady, noMicrophone, openTalk, waitNext } from './talk';

/**
 * Chat-style conversation screenshots (T120): per grade group 1-2 and 5-6, at the project size (mobile / tablet) and,
 * from the tablet project, sideways 1280x800 (tablet-landscape). Taken after the entrance has settled.
 * Folder: docs/design/screens-t120/.
 */
const dir = new URL('../../docs/design/screens-t120/', import.meta.url).pathname;

for (const grade of ['1-2', '5-6'] as const) {
  for (const landscape of [false, true]) {
    test(`t120 talk chat ${grade}${landscape ? ' landscape' : ''}`, async ({ page }, testInfo) => {
      test.skip(landscape && testInfo.project.name !== 'tablet', 'landscape is taken once, from the tablet project');
      mkdirSync(dir, { recursive: true });
      const label = landscape ? 'tablet-landscape' : testInfo.project.name;
      if (landscape) await page.setViewportSize({ width: 1280, height: 800 });
      const shot = (name: string) => page.screenshot({ path: `${dir}/talk-${name}-${grade}-${label}.png`, animations: 'disabled' });
      await setFixedTime(page, NOON);
      await fakeSpeech(page);
      await noMicrophone(page);
      await seed(page, { [PROFILE_KEY]: profileJson(grade) });
      await openTalk(page);
      await page.getByTestId('talk-start').click();
      await choicesReady(page, 0);
      await waitForSettled(page.getByTestId('mongle-bubble'));
      await shot('turn1');

      await answer(page, 0);
      await expect(page.getByTestId('my-bubble')).toBeVisible();
      await expect(page.getByTestId('mongle-line')).not.toHaveText(/^(How|Hi!)/);
      await waitForSettled(page.getByTestId('my-bubble'));
      await waitForSettled(page.getByTestId('mongle-bubble'));
      await page.waitForTimeout(500); // scroll-to-bottom of the chat
      await shot('answered');
      await waitNext(page, 0);

      await choicesReady(page, 1);
      await answer(page, 1);
      await waitNext(page, 1);
      await choicesReady(page, 2);
      await waitForSettled(page.getByTestId('mongle-bubble'));
      await page.waitForTimeout(500);
      await shot('turn3-history');
    });
  }
}

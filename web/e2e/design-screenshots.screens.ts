import { mkdirSync } from 'node:fs';
import { openShowcase, test } from './fixtures';

/** Refreshes docs/design/screenshots. Run only via `npm run screenshots` (not part of test:e2e). Dev server. */
test('saves showcase and reward popup screenshots', async ({ page }, testInfo) => {
  await openShowcase(page);
  const dir = new URL('../../docs/design/screenshots/', import.meta.url);
  mkdirSync(dir, { recursive: true });
  const name = testInfo.project.name.replace(/-dev$/, '');
  await page.screenshot({
    path: new URL(`showcase-${name}.png`, dir).pathname,
    fullPage: true,
    animations: 'disabled',
  });
  await page.getByRole('button', { name: '보상 팝업 열기' }).click();
  await page.waitForTimeout(500);
  await page.screenshot({ path: new URL(`reward-${name}.png`, dir).pathname });
});

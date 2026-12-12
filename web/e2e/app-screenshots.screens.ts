import { mkdirSync } from 'node:fs';
import { test, waitForEntrance, setFixedTime } from './fixtures';
import {
  NOON,
  PROFILE_KEY,
  answerCard,
  fakeSpeech,
  playRound,
  profileJson,
  startRound,
  usageKey,
  wrongCard,
} from './game';

/** Refreshes docs/design/screenshots for setup, home, game, result and limit (production build). `npm run screenshots`. */
const dir = new URL('../../docs/design/screenshots/', import.meta.url);
const GRADES = [
  ['1-2', '1~2학년'],
  ['3-4', '3~4학년'],
  ['5-6', '5~6학년'],
] as const;
const PACK = { '1-2': 'g2-food', '3-4': 'g4-town', '5-6': 'g6-nature' } as const;
const COUNT = { '1-2': 5, '3-4': 8, '5-6': 10 } as const;

test('saves setup screenshots', async ({ page }, testInfo) => {
  mkdirSync(dir, { recursive: true });
  const name = testInfo.project.name;
  const shot = (file: string) =>
    page.screenshot({ path: new URL(`${file}-${name}.png`, dir).pathname, animations: 'disabled' });

  await page.goto('/');
  await waitForEntrance(page);
  await shot('setup-empty');

  await page.getByRole('button', { name: '시작하기!' }).click({ force: true });
  await page.getByLabel('별명').fill('가나다라마바사아자');
  await page.waitForTimeout(400);
  await shot('setup-problems');

  for (const [grade, label] of GRADES) {
    await page.getByLabel('별명').fill('콩이');
    await page.getByRole('radio', { name: label }).click();
    await page.waitForTimeout(400);
    await shot(`setup-${grade}`);
  }
});

for (const [grade] of GRADES) {
  test(`saves first-game screenshots for ${grade}`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    mkdirSync(dir, { recursive: true });
    const name = testInfo.project.name;
    const shot = (file: string, fullPage = false) =>
      page.screenshot({ path: new URL(`${file}-${grade}-${name}.png`, dir).pathname, animations: 'disabled', fullPage });
    await setFixedTime(page, NOON);
    await fakeSpeech(page);
    await page.addInitScript(
      ({ key, profile }) => {
        if (sessionStorage.getItem('shot-seeded')) return;
        sessionStorage.setItem('shot-seeded', '1');
        localStorage.setItem(key, profile);
      },
      { key: PROFILE_KEY, profile: profileJson(grade) },
    );

    await page.goto('/home');
    await waitForEntrance(page);
    await page.waitForTimeout(500);
    await shot('home');
    await shot('home-full', true);
    await page.locator('[data-testid="pack-card"][data-locked="true"]').first().click();
    await page.waitForTimeout(400);
    await shot('home-locked');

    await page.goto(`/play/listen/${PACK[grade]}`);
    await page.getByTestId('start-round').waitFor();
    await page.waitForTimeout(400);
    await shot('game-ready');
    await startRound(page);
    await page.waitForTimeout(600);
    await shot('game-asking');
    await (await wrongCard(page)).click();
    await page.waitForTimeout(450);
    await shot('game-retry');
    await (await answerCard(page)).click();
    await page.waitForTimeout(250);
    await shot('game-correct');
    await page.locator('[data-dot="1"][data-status="current"]').waitFor();
    await page.waitForTimeout(500);
    await (await wrongCard(page)).click();
    await page.waitForTimeout(450);
    await (await wrongCard(page)).click();
    await page.waitForTimeout(900);
    await shot('game-reveal');
    await page.locator('[data-dot="2"][data-status="current"]').waitFor();
    await page.getByRole('button', { name: '나가기' }).click();
    await page.waitForTimeout(400);
    await shot('game-quit');
    await page.getByRole('button', { name: '계속하기' }).click();
    await playRound(page, Array.from({ length: COUNT[grade] - 2 }, () => 'right' as const), 2);
    await page.waitForTimeout(1800);
    await shot('result');
    await shot('result-full', true);

    // the 3rd round of the day: goodbye card instead of 한 번 더
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify({ v: 1, day: '2026-11-22', plays: 2 }));
    }, usageKey);
    await page.reload();
    await startRound(page);
    await playRound(page, Array.from({ length: COUNT[grade] }, (_, i) => i === 0 ? 'reveal' : 'right'));
    await page.waitForTimeout(1800);
    await shot('result-last');

    await page.reload();
    await page.getByTestId('limit-screen').waitFor();
    await page.waitForTimeout(800);
    await shot('limit');
  });

  test(`saves the reading-mode screenshot for ${grade}`, async ({ page }, testInfo) => {
    const name = testInfo.project.name;
    await setFixedTime(page, NOON);
    await fakeSpeech(page, 'missing');
    await page.addInitScript(
      ({ key, profile }) => {
        localStorage.setItem(key, profile);
      },
      { key: PROFILE_KEY, profile: profileJson(grade) },
    );
    await page.goto(`/play/listen/${PACK[grade]}`);
    await startRound(page);
    await page.waitForTimeout(600);
    await page.screenshot({
      path: new URL(`game-reading-${grade}-${name}.png`, dir).pathname,
      animations: 'disabled',
    });
  });
}

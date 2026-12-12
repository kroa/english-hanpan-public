import { mkdirSync } from 'node:fs';
import { test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';
import { answer, choicesReady, noMicrophone, openTalk, practise, talk, waitNext, wrong } from './talk';
import { expect } from './fixtures';

/**
 * Conversation screenshots (intro, turn, different answer, practice, result) per grade, for the
 * conversation-screens.md 10절 checklist. Written to TALK_SHOTS_DIR (default test-results/talk-shots).
 */
const dir = process.env.TALK_SHOTS_DIR ?? new URL('../../test-results/talk-shots/', import.meta.url).pathname;

for (const grade of ['1-2', '3-4', '5-6'] as const) {
  test(`talk screenshots ${grade}`, async ({ page }, testInfo) => {
    mkdirSync(dir, { recursive: true });
    const shot = async (name: string, fullPage = false) => {
      await page.screenshot({ path: `${dir}/talk-${name}-${grade}-${testInfo.project.name}.png`, animations: 'disabled', fullPage });
    };
    await setFixedTime(page, NOON);
    await fakeSpeech(page);
    await noMicrophone(page);
    await seed(page, { [PROFILE_KEY]: profileJson(grade) });

    await page.goto('/home');
    await waitForSettled(page.getByTestId('talk-entry'));
    await shot('home', true);

    await openTalk(page);
    await waitForSettled(page.getByTestId('talk-start'));
    await shot('intro');

    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await waitForSettled(page.getByTestId('mongle-bubble'));
    await shot('turn');

    await wrong(page, 0, 0);
    await expect(page.getByTestId('talk-hint')).toBeVisible();
    await waitForSettled(page.getByTestId('talk-hint'));
    await shot('wrong');

    if (grade !== '1-2') {
      await page.getByTestId('meaning-toggle').click();
      await shot('meaning');
    }

    await answer(page, 0);
    await expect(page.getByTestId('my-bubble')).toBeVisible();
    await expect(page.getByTestId('mongle-line')).not.toHaveText(/How|Hi!/);
    await waitForSettled(page.getByTestId('my-bubble'));
    await shot('correct');
    await waitNext(page, 0);
    for (const i of [1, 2]) {
      await answer(page, i);
      await waitNext(page, i);
    }
    await expect(talk(page)).toHaveAttribute('data-phase', 'practice');
    await waitForSettled(page.getByTestId('practice-line'));
    await shot('practice');
    await practise(page, ['done', 'done', 'done']);
    await page.getByTestId('talk-result').click();
    await waitForSettled(page.getByTestId('talk-again'));
    await shot('done', true);
  });
}

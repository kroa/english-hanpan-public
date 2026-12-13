import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PARENT_KEY, PROFILE_ID, PROFILE_KEY, fakeSpeech, parentJson, profileJson, progressKey, seed, stored, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';
import { choiceByText, choicesReady, noMicrophone, practise, talk, waitNext, wrong } from './talk';

/** ADR 0022: course conversation scenes on the production build. Middle/high/adult only; elementary never sees them. */
const shots = process.env.COURSE_TALK_SHOTS_DIR;
const SCENE_ID = 'course-mb-u1-classroom';
interface CourseScene {
  turns: { id: string; answer?: { line: { en: string } }; wrong?: { line: { en: string } }[]; choices?: { line: { en: string } }[] }[];
}
const scene = JSON.parse(readFileSync(new URL(`../src/data/talk/course/scenes/${SCENE_ID}.json`, import.meta.url), 'utf8')) as CourseScene;
const profileV3 = (ageBand: string) => JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname: '하늘', ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
  await noMicrophone(page);
});

/** Plays an open-start course scene file to the result screen. */
async function playScene(page: import('@playwright/test').Page, sc: CourseScene): Promise<void> {
  await page.getByTestId('talk-start').click();
  for (let i = 0; i < sc.turns.length; i++) {
    await choicesReady(page, i, sc as never);
    const t = sc.turns[i];
    await choiceByText(page, (t?.answer ?? t?.choices?.[0])?.line.en ?? '').click();
    await waitNext(page, i, sc as never);
  }
  await practise(page, ['done', 'done', 'done']);
  await waitForSettled(page.getByTestId('talk-again'));
}

const sceneFile = (id: string): CourseScene => JSON.parse(readFileSync(new URL(`../src/data/talk/course/scenes/${id}.json`, import.meta.url), 'utf8')) as CourseScene;
const INDEX = (JSON.parse(readFileSync(new URL('../src/data/talk/course/index.json', import.meta.url), 'utf8')) as { scenes: { id: string; courseId: string; unitId: string }[] }).scenes;

test('adult: home entry -> talk, and map -> unit -> talk -> full 4 turns (the same flow the 대표 tried)', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('adult'), [PARENT_KEY]: await parentJson() });
  await page.goto('/home');
  await waitForEntrance(page);
  const entry = page.getByTestId('teen-talk-entry');
  await expect(entry).toBeVisible();
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('course-entry').click({ force: true });
  await expect(page).toHaveURL(/\/courses$/);
  await waitForEntrance(page);
  await page.getByTestId('course-node').nth(0).click({ force: true });
  await waitForSettled(page.getByTestId('unit-words'));
  await expect(page.getByTestId('unit-talk')).toBeVisible();
  await page.getByTestId('unit-talk').click();
  await expect(page).toHaveURL(/\/talk\/course-ad-u1-airport$/);
  await playScene(page, sceneFile('course-ad-u1-airport'));
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('talk-home').click();
  await expect(page).toHaveURL(/\/home$/);
  await waitForEntrance(page);
  await page.getByTestId('teen-talk-entry').click();
  await expect(page).toHaveURL(/\/talk\/course-ad-u1-airport$/);
});

for (const [band, course] of [['middle', 'mid-basic'], ['high', 'high-vocab'], ['adult', 'adult-daily']] as const) {
  test(`${band}: every unit with a script shows the button (unit screen reached from a fully done course)`, async ({ page }) => {
    const done = Object.fromEntries(INDEX.filter((s) => s.courseId === course).map((s) => [s.unitId, 3]));
    await seed(page, { [PROFILE_KEY]: profileV3(band), [PARENT_KEY]: await parentJson(), [progressKey]: JSON.stringify({ v: 1, stars: 3, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {}, courseDone: { [course]: done } }) });
    for (const s of INDEX.filter((x) => x.courseId === course)) {
      await page.goto(`/course/${course}/${s.unitId}`);
      await waitForSettled(page.getByTestId('unit-words'));
      await expect(page.getByTestId('unit-talk'), s.unitId).toBeVisible();
      await page.getByTestId('unit-talk').click();
      await expect(page).toHaveURL(new RegExp(`/talk/${s.id}$`));
      await expect(talk(page)).toHaveAttribute('data-phase', 'intro');
    }
  });
}

test('middle: unit button -> one full course talk -> result, stars saved, no daily limit', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson() });
  await page.goto('/course/mid-basic/mb-u1-school');
  await waitForSettled(page.getByTestId('unit-words'));
  await page.getByTestId('unit-talk').click();
  await expect(page).toHaveURL(new RegExp(`/talk/${SCENE_ID}$`));
  await expect(talk(page)).toHaveAttribute('data-phase', 'intro');
  await expectNoSeriousA11yViolations(page);
  await page.getByTestId('talk-start').click();
  for (let i = 0; i < scene.turns.length; i++) {
    await choicesReady(page, i, scene as never);
    if (i === 0) {
      await wrong(page, 0, 1, scene as never); // the grammar-error choice shows the retry reaction
      await choicesReady(page, 0, scene as never);
    }
    if (i === 1) {
      await expectNoHorizontalScroll(page);
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      if (shots) {
        mkdirSync(shots, { recursive: true });
        await page.screenshot({ path: `${shots}/course-talk-${test.info().project.name}.png`, animations: 'disabled' });
      }
    }
    const t = scene.turns[i];
    await choiceByText(page, (t?.answer ?? t?.choices?.[0])?.line.en ?? '').click();
    await waitNext(page, i, scene as never);
  }
  await practise(page, ['done', 'done', 'done']);
  await waitForSettled(page.getByTestId('talk-again'));
  await expectNoSeriousA11yViolations(page);
  const saved = await stored<{ talks?: Record<string, { best: number }> }>(page, progressKey);
  expect(saved?.talks?.[SCENE_ID]?.best ?? 0).toBeGreaterThan(0);
});

for (const [band, course, unit, id] of [
  ['high', 'high-vocab', 'hv-u1-society', 'course-hv-u1-volunteer'],
  ['adult', 'adult-daily', 'ad-u1-airport', 'course-ad-u1-airport'],
] as const) {
  test(`${band}: the unit shows its conversation button and opens the scene`, async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileV3(band), [PARENT_KEY]: await parentJson() });
    await page.goto(`/course/${course}/${unit}`);
    await waitForSettled(page.getByTestId('unit-words'));
    await page.getByTestId('unit-talk').click();
    await expect(page).toHaveURL(new RegExp(`/talk/${id}$`));
    await expect(talk(page)).toHaveAttribute('data-phase', 'intro');
    await waitForEntrance(page);
  });
}

test('elementary: a direct course address goes home; the talk list never shows course scenes', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileJson(5), [PARENT_KEY]: await parentJson() });
  await page.goto(`/talk/${SCENE_ID}`);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('talk-screen')).toHaveCount(0);
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.locator('[href*="course-"], [data-scene^="course-"]')).toHaveCount(0);
  await page.goto('/course/mid-basic/mb-u1-school');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('unit-talk')).toHaveCount(0);
});

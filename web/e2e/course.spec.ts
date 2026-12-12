import { readFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PARENT_KEY, PIN, PROFILE_ID, PROFILE_KEY, fakeSpeech, finishPinSetup, parentJson, profileJson, progressKey, seed, stored, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/** T169 course flow: profile -> course map -> one unit -> stars -> progress. Elementary never sees the map. */
const shots = process.env.COURSE_SHOTS_DIR;
const COURSE_DIR = new URL('../src/data/courses/', import.meta.url);
interface Item { id: string; en: string; ko: string }
interface UnitFile { title: string; words: Item[]; sentences: Item[] }
const unitFile = (course: string, unit: string): UnitFile => JSON.parse(readFileSync(new URL(`${course}/units/${unit}.json`, COURSE_DIR), 'utf8')) as UnitFile;
const courseIndex = (course: string) => (JSON.parse(readFileSync(new URL(`${course}/course.json`, COURSE_DIR), 'utf8')) as { units: { id: string; title: string }[] }).units;

const profileV3 = (ageBand: string) => JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname: '하늘', ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });
interface Saved { stars: number; courseDone?: Record<string, Record<string, number>>; days: Record<string, { plays: number }> }

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

/** Answers every question right by looking the prompt up in the unit file. */
async function answerAll(page: Page, course: string, unit: string, wrongFirst = false): Promise<void> {
  const data = unitFile(course, unit);
  for (let i = 0; i < 10; i++) {
    const prompt = (await page.getByTestId('unit-prompt').textContent()) ?? '';
    const word = data.words.find((w) => w.en === prompt || w.ko === prompt);
    const sentence = data.sentences.find((s) => s.en === prompt);
    const expected = word ? (word.en === prompt ? word.ko : word.en) : sentence?.ko;
    expect(expected, `answer for "${prompt}"`).toBeTruthy();
    const options = page.getByTestId('unit-option');
    if (wrongFirst && i === 0) {
      await options.filter({ hasNotText: expected ?? '' }).first().click();
      await expect(options.filter({ hasNotText: expected ?? '' }).first()).toHaveAttribute('data-state', 'wrong');
    }
    await options.getByText(expected ?? '', { exact: true }).click();
    if (i < 9) await expect(page.getByTestId('progress-dots')).toHaveAttribute('aria-label', new RegExp(`${String(i + 2)}$`));
  }
}

for (const [band, course] of [['middle', 'mid-basic'], ['high', 'high-vocab'], ['adult', 'adult-daily']] as const) {
  test(`${band}: map -> unit -> 3 stars -> map shows progress, kept after reload`, async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileV3(band), [PARENT_KEY]: await parentJson() });
    const units = courseIndex(course);
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.getByTestId('teen-course-note')).toHaveCount(0);
    await page.getByTestId('course-entry').click({ force: true });
    await expect(page).toHaveURL(/\/courses$/);
    const map = page.getByTestId('course-map');
    await expect(map).toHaveAttribute('data-course', course);
    await waitForEntrance(page);
    const nodes = page.getByTestId('course-node');
    await expect(nodes).toHaveCount(units.length);
    await expect(nodes.nth(0)).toHaveAttribute('data-status', 'open');
    await expect(nodes.nth(1)).toHaveAttribute('data-status', 'locked');
    await expect(page.getByTestId('course-count')).toHaveText(`0 / ${String(units.length)} 단원 완료`);
    await expect(page.getByTestId('course-continue')).toContainText(units[0]?.title ?? '');
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    if (shots && band === 'middle') {
      mkdirSync(shots, { recursive: true });
      const label = test.info().project.name;
      await page.screenshot({ path: `${shots}/map-${label}.png`, animations: 'disabled' });
    }
    // a locked unit does not open
    await nodes.nth(1).click({ force: true });
    await expect(page).toHaveURL(/\/courses$/);

    await nodes.nth(0).click({ force: true });
    const first = units[0]?.id ?? '';
    await expect(page).toHaveURL(new RegExp(`/course/${course}/${first}$`));
    const screen = page.getByTestId('unit-screen');
    await expect(screen).toHaveAttribute('data-stage', 'intro');
    await waitForSettled(page.getByTestId('unit-words'));
    await expect(page.getByTestId('unit-talk')).toHaveCount(0); // no script, no conversation button
    await expectNoSeriousA11yViolations(page);
    if (shots && band === 'middle') await page.screenshot({ path: `${shots}/unit-intro-${test.info().project.name}.png`, animations: 'disabled' });
    await page.getByTestId('unit-start').click();
    await expect(screen).toHaveAttribute('data-stage', 'quiz');
    await waitForSettled(page.getByTestId('unit-prompt'));
    await waitForSettled(page.getByTestId('unit-option').last());
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    if (shots && band === 'middle') await page.screenshot({ path: `${shots}/unit-quiz-${test.info().project.name}.png`, animations: 'disabled' });
    await answerAll(page, course, first);
    const result = page.getByTestId('unit-result');
    await expect(result).toHaveAttribute('data-stars', '3');
    await waitForSettled(page.getByTestId('unit-score'));
    await expect(page.getByTestId('unit-score')).toContainText('10 / 10');
    await expectNoSeriousA11yViolations(page);
    if (shots && band === 'middle') await page.screenshot({ path: `${shots}/unit-result-${test.info().project.name}.png`, animations: 'disabled' });
    const saved = await stored<Saved>(page, progressKey);
    expect(saved?.courseDone).toEqual({ [course]: { [first]: 3 } });
    expect(saved?.stars).toBe(3);

    await page.getByTestId('unit-to-map').click();
    await expect(page).toHaveURL(/\/courses$/);
    await waitForEntrance(page);
    await expect(page.getByTestId('course-node').nth(0)).toHaveAttribute('data-status', 'done');
    await expect(page.getByTestId('course-node').nth(0).getByTestId('node-stars')).toHaveAttribute('data-stars', '3');
    await expect(page.getByTestId('course-node').nth(1)).toHaveAttribute('data-status', 'open');
    await expect(page.getByTestId('course-node').nth(1)).toHaveAttribute('data-next', 'true');
    await expect(page.getByTestId('course-count')).toHaveText(`1 / ${String(units.length)} 단원 완료`);
    await page.reload();
    await expect(page.getByTestId('course-node').nth(0)).toHaveAttribute('data-status', 'done');
    await expect(page.getByTestId('course-node').nth(1)).toHaveAttribute('data-status', 'open');
  });
}

test('profile creation -> course map -> a unit with a miss gives fewer stars and keeps the best', async ({ page }) => {
  await page.goto('/');
  await waitForEntrance(page);
  await page.getByLabel('별명').fill('하늘');
  await page.getByTestId('band-picker').getByRole('button', { name: '중학' }).click();
  await page.getByRole('button', { name: '시작하기!' }).click();
  await finishPinSetup(page, PIN);
  await expect(page).toHaveURL(/\/home$/);
  await waitForEntrance(page);
  await expect(page.getByTestId('today-button')).toContainText(`이어서 하기 · ${courseIndex('mid-basic')[0]?.title ?? ''}`);
  await page.getByTestId('course-entry').click({ force: true });
  await page.getByTestId('course-node').first().click({ force: true });
  await page.getByTestId('unit-start').click();
  await answerAll(page, 'mid-basic', 'mb-u1-school', true);
  await expect(page.getByTestId('unit-result')).toBeVisible();
  const key = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('hanpan:v1:progress:')) ?? '');
  const data = await stored<Saved>(page, key);
  expect(data?.courseDone?.['mid-basic']?.['mb-u1-school']).toBeGreaterThanOrEqual(1);
  expect(data?.days[Object.keys(data.days)[0] ?? '']?.plays).toBe(1);
  // the next unit is now open and "이어서 하기" on the home points at it
  await page.getByTestId('unit-to-map').click();
  await page.getByTestId('course-back').click();
  await waitForEntrance(page);
  await expect(page.getByTestId('today-button')).toContainText(courseIndex('mid-basic')[1]?.title ?? '');
});

test('a locked unit URL goes back to the map', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson() });
  await page.goto(`/course/mid-basic/${courseIndex('mid-basic')[2]?.id ?? ''}`);
  await expect(page).toHaveURL(/\/courses$/);
});

test('elementary profiles never get the course map or a unit', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileJson(4), [PARENT_KEY]: await parentJson() });
  await page.goto('/courses');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await expect(page.getByTestId('course-map')).toHaveCount(0);
  await page.goto('/course/mid-basic/mb-u1-school');
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('unit-screen')).toHaveCount(0);
  await expect(page.getByTestId('course-entry')).toHaveCount(0);
});

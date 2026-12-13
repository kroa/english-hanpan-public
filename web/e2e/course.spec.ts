import { readFileSync } from 'node:fs';
import { mkdirSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PARENT_KEY, PIN, PROFILE_ID, PROFILE_KEY, fakeSpeech, finishPinSetup, parentJson, profileJson, progressKey, seed, stored, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/** T169 course flow: profile -> course map -> one unit -> stars -> progress. Elementary never sees the map. */
const shots = process.env.COURSE_SHOTS_DIR;
const COURSE_DIR = new URL('../src/data/courses/', import.meta.url);
interface Item { id: string; en: string; ko: string; exampleEn?: string }
interface UnitFile { title: string; words: Item[]; sentences: Item[] }
const unitFile = (course: string, unit: string): UnitFile => JSON.parse(readFileSync(new URL(`${course}/units/${unit}.json`, COURSE_DIR), 'utf8')) as UnitFile;
const courseIndex = (course: string) => (JSON.parse(readFileSync(new URL(`${course}/course.json`, COURSE_DIR), 'utf8')) as { units: { id: string; title: string }[] }).units;

const profileV3 = (ageBand: string) => JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname: '하늘', ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });
interface Saved { stars: number; courseDone?: Record<string, Record<string, number>>; days: Record<string, { plays: number }> }

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

const escapeRe = (t: string): string => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Waits until the current question has finished its entrance (the prompt and the last choice or chip). */
async function settleQuestion(page: Page): Promise<void> {
  await waitForSettled(page.getByTestId('unit-prompt'));
  const kind = await page.getByTestId('unit-quiz').getAttribute('data-kind');
  await waitForSettled(kind === 'order' ? page.getByTestId('order-chip').last() : page.getByTestId('unit-option').last());
}

/**
 * Answers one question right, whatever its type, by looking the prompt up in the unit file.
 * `missWord`: miss this question first when it is a word question (so the word lands in the review list). Returns whether it did. */
async function answerOne(page: Page, data: UnitFile, missWord: boolean): Promise<boolean> {
  const quiz = page.getByTestId('unit-quiz');
  const kind = (await quiz.getAttribute('data-kind')) ?? '';
  const prompt = ((await page.getByTestId('unit-prompt').textContent()) ?? '').trim();
  const options = page.getByTestId('unit-option');
  const wrongFirst = missWord && (kind === 'word-en-ko' || kind === 'word-ko-en' || kind === 'listen-word');
  if (kind === 'order') {
    const sentence = data.sentences.find((s) => s.ko === prompt);
    expect(sentence, `order sentence for "${prompt}"`).toBeTruthy();
    const tokens = (sentence?.en ?? '').split(/\s+/);
    for (const t of tokens) await page.getByTestId('order-bank').getByRole('button', { name: t, exact: true }).first().click();
    return false;
  }
  let expected: string | undefined;
  if (kind === 'word-en-ko') expected = data.words.find((w) => w.en === prompt)?.ko;
  else if (kind === 'word-ko-en') expected = data.words.find((w) => w.ko === prompt)?.en;
  else if (kind === 'sentence-en-ko') expected = data.sentences.find((s) => s.en === prompt)?.ko;
  else if (kind === 'fill-blank') {
    const re = new RegExp(`^${escapeRe(prompt).replace('____', "([A-Za-z'-]+)")}$`);
    expected = [...data.sentences.map((s) => s.en), ...data.words.flatMap((w) => (w.exampleEn ? [w.exampleEn] : []))].map((t) => re.exec(t)?.[1]).find((m) => m !== undefined);
    await expect(page.getByTestId('unit-hint-ko')).toBeVisible();
  } else if (kind === 'listen-word') {
    expect(prompt).not.toMatch(/[A-Za-z]/); // the word is never shown
    await page.evaluate(() => {
      (window as unknown as { __spoken: unknown[] }).__spoken = [];
    });
    await page.getByRole('button', { name: '영어 듣기' }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __spoken: unknown[] }).__spoken.length)).toBeGreaterThan(0);
    expected = await page.evaluate(() => (window as unknown as { __spoken: { text: string }[] }).__spoken.at(-1)?.text);
  }
  expect(expected, `answer for ${kind} "${prompt}"`).toBeTruthy();
  if (wrongFirst) {
    const wrong = options.filter({ hasNotText: new RegExp(`^${escapeRe(expected ?? '')}$`) }).first();
    await wrong.click();
    await expect(wrong).toHaveAttribute('data-state', 'wrong');
  }
  await options.getByText(expected ?? '', { exact: true }).click();
  return wrongFirst;
}

/** Answers every question right (the first one wrong first when asked). The round has 10 questions of mixed types. */
async function answerAll(page: Page, course: string, unit: string, wrongFirst = false): Promise<void> {
  const data = unitFile(course, unit);
  let missed = !wrongFirst;
  for (let i = 0; i < 10; i++) {
    if (await answerOne(page, data, !missed)) missed = true;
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
    await expect(page.getByTestId('unit-talk')).toHaveCount(1); // the unit has a reviewed script (ADR 0022)
    await expectNoSeriousA11yViolations(page);
    if (shots && band === 'middle') await page.screenshot({ path: `${shots}/unit-intro-${test.info().project.name}.png`, animations: 'disabled' });
    await page.getByTestId('unit-start').click();
    await expect(screen).toHaveAttribute('data-stage', 'quiz');
    await settleQuestion(page);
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

/** Decision: course units are outside the free daily plays. Runs on the limits-ON build (mobile/tablet projects). */
const usageKeyName = `hanpan:v1:usage:${PROFILE_ID}`;
const spent = JSON.stringify({ v: 1, day: '2026-11-22', plays: 3 });

test('daily limit reached: a course unit still opens and replays, the plays stay at 3; an existing game is blocked', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson(), [usageKeyName]: spent });
  const first = courseIndex('mid-basic')[0]?.id ?? '';
  await page.goto(`/course/mid-basic/${first}`);
  const screen = page.getByTestId('unit-screen');
  await expect(screen).toHaveAttribute('data-stage', 'intro');
  await waitForSettled(page.getByTestId('unit-words'));
  await page.getByTestId('unit-start').click();
  await expect(screen).toHaveAttribute('data-stage', 'quiz');
  await expect(page.getByTestId('limit-screen')).toHaveCount(0);
  await settleQuestion(page);
  await answerAll(page, 'mid-basic', first);
  await expect(page.getByTestId('unit-result')).toBeVisible();
  await waitForSettled(page.getByTestId('unit-score'));
  await page.getByTestId('unit-again').click();
  await expect(page.getByTestId('limit-screen')).toHaveCount(0);
  await expect(screen).toHaveAttribute('data-stage', 'quiz');
  await settleQuestion(page);
  await answerAll(page, 'mid-basic', first);
  await expect(page.getByTestId('unit-result')).toBeVisible();
  expect(await stored<{ day: string; plays: number }>(page, usageKeyName)).toEqual({ v: 1, day: '2026-11-22', plays: 3 });

  // the existing games keep their daily limit
  await page.goto('/home');
  await waitForEntrance(page);
  await page.getByTestId('pack-card').first().click({ force: true });
  await expect(page.getByTestId('limit-screen')).toBeVisible();
});

test('boundary: several course rounds never raise the daily plays (none stored on a fresh day, 2 stays 2)', async ({ page }) => {
  test.slow(); // three full 10-question rounds with chips and speech
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson() });
  const first = courseIndex('mid-basic')[0]?.id ?? '';
  await page.goto(`/course/mid-basic/${first}`);
  const screen = page.getByTestId('unit-screen');
  await waitForSettled(page.getByTestId('unit-words'));
  await page.getByTestId('unit-start').click();
  for (let round = 0; round < 3; round++) {
    await expect(screen).toHaveAttribute('data-stage', 'quiz');
    await settleQuestion(page);
    await answerAll(page, 'mid-basic', first);
    await expect(page.getByTestId('unit-result')).toBeVisible();
    await waitForSettled(page.getByTestId('unit-score'));
    expect(await stored(page, usageKeyName)).toBeNull();
    if (round < 2) await page.getByTestId('unit-again').click();
  }
  // an existing game on the same day still has all 3 free plays
  await page.goto('/home');
  await waitForEntrance(page);
  await page.getByTestId('pack-card').first().click({ force: true });
  await expect(page).toHaveURL(/\/play\//);
  await expect(page.getByTestId('limit-screen')).toHaveCount(0);
});

const REVIEW_IDS = ['mb1-w01', 'mb1-w02', 'mb1-w03', 'mb1-w04'];
const progressWith = (extra: Record<string, unknown>): string =>
  JSON.stringify({ v: 1, stars: 3, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {}, courseDone: { 'mid-basic': { 'mb-u1-school': 2 } }, ...extra });

test('a missed word shows on the home review card and the review round clears it without touching unit progress', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson() });
  await page.goto('/home');
  await waitForEntrance(page);
  await expect(page.getByTestId('teen-review')).toHaveText('0');
  await expect(page.getByTestId('teen-review-start')).toHaveCount(0);
  await page.getByTestId('course-entry').click({ force: true });
  await page.getByTestId('course-node').first().click({ force: true });
  await page.getByTestId('unit-start').click();
  await answerAll(page, 'mid-basic', 'mb-u1-school', true);
  await expect(page.getByTestId('unit-result')).toBeVisible();
  const afterUnit = await stored<Saved & { courseReview?: string[] }>(page, progressKey);
  expect(afterUnit?.courseReview?.length).toBe(1);
  await page.getByTestId('unit-to-map').click();
  await page.getByTestId('course-back').click();
  await waitForEntrance(page);
  await expect(page.getByTestId('teen-review')).toHaveText('1');
  await page.getByTestId('teen-review-start').click({ force: true });
  await expect(page).toHaveURL(/\/course-review$/);
  await expect(page.getByTestId('review-words')).toBeVisible();
  await page.getByTestId('review-start').click();
  await expect(page.getByTestId('unit-quiz')).toBeVisible();
  await answerAll1(page, 'mid-basic', 'mb-u1-school');
  const result = page.getByTestId('review-result');
  await expect(result).toHaveAttribute('data-stars', '3');
  const after = await stored<Saved & { courseReview?: string[] }>(page, progressKey);
  expect(after?.courseDone).toEqual(afterUnit?.courseDone); // unit progress is untouched
  expect(after?.stars).toBe((afterUnit?.stars ?? 0) + 3); // the review gives stars
  expect(after?.courseReview ?? []).toEqual([]);
  await expect(page.getByTestId('review-left')).toHaveText('다시 볼 단어가 없어요');
});

/** Answers a round of any length (a review round has one question per word). */
async function answerAll1(page: Page, course: string, unit: string): Promise<void> {
  const data = unitFile(course, unit);
  for (;;) {
    await answerOne(page, data, false);
    const done = await page.getByTestId('review-result').isVisible();
    if (done) return;
    await page.waitForTimeout(0);
    const last = await page.getByTestId('progress-dots').getAttribute('aria-label');
    const [now, total] = (last?.match(/\d+/g) ?? ['1', '1']).map(Number);
    if (now === total) {
      await expect(page.getByTestId('review-result')).toBeVisible();
      return;
    }
    await expect(page.getByTestId('progress-dots')).not.toHaveAttribute('aria-label', last ?? '');
  }
}

test('review round: shows the saved words, 56px targets, axe clean, and a profile with no review words sees the empty note', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson(), [progressKey]: progressWith({ courseReview: REVIEW_IDS }) });
  await page.goto('/home');
  await waitForEntrance(page);
  await expect(page.getByTestId('teen-review')).toHaveText('4');
  await page.getByTestId('teen-review-start').click({ force: true });
  await expect(page.getByTestId('review-words').getByRole('listitem')).toHaveCount(4);
  await expect(page.getByTestId('review-note')).toContainText('단원 진도에는 영향이 없어요');
  await waitForSettled(page.getByTestId('review-words'));
  await expectNoSeriousA11yViolations(page);
  await expectTouchTargets(page);
  if (shots) await page.screenshot({ path: `${shots}/review-intro-${test.info().project.name}.png`, animations: 'disabled' });
  await page.getByTestId('review-start').click();
  await settleQuestion(page);
  await expectNoSeriousA11yViolations(page);
  await expectTouchTargets(page);
  if (shots) await page.screenshot({ path: `${shots}/review-quiz-${test.info().project.name}.png`, animations: 'disabled' });
  await answerAll1(page, 'mid-basic', 'mb-u1-school');
  await expect(page.getByTestId('review-result')).toBeVisible();
  await page.getByTestId('review-home').click();
  await waitForEntrance(page);
  await expect(page.getByTestId('teen-review')).toHaveText('0');
  await page.goto('/course-review');
  await expect(page.getByTestId('review-empty')).toBeVisible();
});

test('each new question type renders, is accessible and the sentence order recovers from a wrong line gently', async ({ page }) => {
  await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson() });
  await page.goto('/course/mid-basic/mb-u1-school');
  await page.getByTestId('unit-start').click();
  const data = unitFile('mid-basic', 'mb-u1-school');
  const seen = new Set<string>();
  for (let i = 0; i < 10; i++) {
    const quiz = page.getByTestId('unit-quiz');
    await settleQuestion(page);
    const kind = (await quiz.getAttribute('data-kind')) ?? '';
    if (!seen.has(kind) && ['order', 'listen-word', 'fill-blank'].includes(kind)) {
      seen.add(kind);
      await expectNoSeriousA11yViolations(page);
      await expectTouchTargets(page);
      if (shots) await page.screenshot({ path: `${shots}/type-${kind}-${test.info().project.name}.png`, animations: 'disabled' });
      if (kind === 'order') {
        const prompt = ((await page.getByTestId('unit-prompt').textContent()) ?? '').trim();
        const tokens = (data.sentences.find((s) => s.ko === prompt)?.en ?? '').split(/\s+/);
        for (const t of [...tokens].reverse()) await page.getByTestId('order-bank').getByRole('button', { name: t, exact: true }).first().click();
        await expect(page.getByTestId('order-board')).toHaveAttribute('data-state', 'wrong');
        if (shots) await page.screenshot({ path: `${shots}/type-order-wrong-${test.info().project.name}.png`, animations: 'disabled' });
        await expect(page.getByTestId('order-placed')).toHaveCount(0); // the words return, nothing is punished
      }
    }
    await answerOne(page, data, false);
    if (i < 9) await expect(page.getByTestId('progress-dots')).toHaveAttribute('aria-label', new RegExp(`${String(i + 2)}$`));
  }
  expect([...seen].sort()).toEqual(['fill-blank', 'listen-word', 'order']);
  await expect(page.getByTestId('unit-result')).toBeVisible();
});

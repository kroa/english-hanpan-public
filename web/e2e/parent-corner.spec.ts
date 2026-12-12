import { readdirSync, readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import {
  NOON,
  PARENT_KEY,
  PIN,
  PROFILE_KEY,
  fakeSpeech,
  finishPinSetup,
  parentJson,
  profileJson,
  seed,
  stored,
  tapDigits,
  trackApi,
  waitForSettled,
} from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Parent corner PR3 (summary, settings, pass, info) and PR4 (erase records), docs/specs/parent-corner.md 9절 (numbers follow the new spec).
 * Clock fixed at NOON (Sunday 2026-11-22 12:00 KST). Production build, 390x844 and 820x1180.
 */
const PROGRESS_KEY = 'hanpan:v1:progress:e2e-1';
const sheet = (page: Page) => page.getByTestId('parent-gate');
const wordIds = (() => {
  const file = readdirSync(new URL('../src/data/packs/', import.meta.url))
    .filter((f) => f.endsWith('.json'))
    .sort()[0] as string;
  const pack = JSON.parse(readFileSync(new URL(`../src/data/packs/${file}`, import.meta.url), 'utf8')) as { words: { id: string }[] };
  return pack.words.slice(0, 7).map((w) => w.id);
})();

/** A week's record ending on the fixed Sunday 2026-11-22 (week 11-16..11-22), last week 11-09..11-15. */
function weekProgress(days: number, withLastWeek = false): string {
  const week = ['2026-11-16', '2026-11-17', '2026-11-18', '2026-11-19', '2026-11-20', '2026-11-21', '2026-11-22'].slice(0, days);
  const dayStats: Record<string, unknown> = {};
  for (const d of week) {
    dayStats[d] = { plays: 2, stars: 3, correct: 7, total: 10, g: { listen: { p: 1, c: 4, t: 5 }, spelling: { p: 1, c: 3, t: 5 } } };
  }
  if (withLastWeek) dayStats['2026-11-10'] = { plays: 1, stars: 1, correct: 5, total: 10 };
  const words: Record<string, unknown> = {};
  for (const id of wordIds) words[id] = { c: 1, w: 0, last: '2026-11-22', first: '2026-11-18' };
  return JSON.stringify({
    v: 1,
    stars: 40,
    attendance: { lastDay: '2026-11-22', streak: days, best: 7 },
    words,
    days: dayStats,
    stickers: { 'first-star': '2026-11-19' },
  });
}

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function enterPin(page: Page, pin: string): Promise<void> {
  await tapDigits(page, pin);
  await page.getByTestId('gate-submit').click();
}

async function openParent(page: Page, progress: string | null): Promise<void> {
  await seed(page, {
    [PROFILE_KEY]: profileJson('3-4'),
    [PARENT_KEY]: await parentJson(PIN, {}),
    ...(progress ? { [PROGRESS_KEY]: progress } : {}),
  });
  await page.goto('/parent');
  await expect(sheet(page)).toBeVisible();
  await waitForSettled(sheet(page));
  await enterPin(page, PIN);
  await expect(page.getByTestId('parent-screen')).toBeVisible();
  await waitForSettled(page.getByTestId('parent-summary'));
}

const confirmSheet = (page: Page) => page.getByTestId('pin-confirm');
async function confirmPin(page: Page, pin: string): Promise<void> {
  await expect(confirmSheet(page)).toBeVisible();
  await waitForSettled(confirmSheet(page));
  await tapDigits(page, pin);
  await page.getByTestId('confirm-submit').click();
}
const grade = async (page: Page) => Number(((await stored<{ profile: { ageBand: string } }>(page, PROFILE_KEY)) ?? { profile: { ageBand: 'elem-0' } }).profile.ageBand.replace('elem-', ''));
const stars = async (page: Page) => (await stored<{ stars: number }>(page, PROGRESS_KEY))?.stars;

test.describe('summary (시안 1안)', () => {
  test('19 + 20 + 21: 5 days with last week: bar 5/7, streak, new words (max 5 of 7), games, stars, stickers, change', async ({ page }) => {
    const api = trackApi(page);
    await openParent(page, weekProgress(5, true));
    await expect(page.getByTestId('attend-label')).toHaveText('이번 주 출석 5/7일');
    await expect(page.getByTestId('attend-bar')).toHaveAttribute('aria-valuenow', '5');
    await expect(page.getByTestId('sum-days')).toHaveText('5일');
    await expect(page.getByTestId('sum-streak')).toHaveText('5일');
    await expect(page.getByTestId('sum-stars')).toHaveText('15개');
    await expect(page.getByTestId('sum-note')).toHaveText('이번 주 받은 스티커 1개');
    await expect(page.getByTestId('words-count')).toHaveText('7개');
    await expect(page.getByTestId('parent-word')).toHaveCount(5);
    await expect(page.getByTestId('parent-game')).toHaveCount(2);
    // 70% this week against 50% last week: +20%p
    await expect(page.getByTestId('accuracy-compare')).toContainText('전체 70%');
    await expect(page.getByTestId('accuracy-compare')).toContainText('+20%p');
    expect(api).toEqual([]);
  });

  test('19 + 21: 7 days fills the bar; without last week it compares from next week', async ({ page }) => {
    await openParent(page, weekProgress(7));
    await expect(page.getByTestId('attend-label')).toHaveText('이번 주 출석 7/7일');
    await expect(page.getByTestId('attend-bar')).toHaveAttribute('aria-valuenow', '7');
    await expect(page.getByTestId('accuracy-compare')).toContainText('다음 주부터 비교해 보여요');
  });

  test('20: no record at all shows the waiting message and an empty bar', async ({ page }) => {
    await openParent(page, null);
    await expect(page.getByTestId('sum-note')).toHaveText('이번 주 첫 놀이를 기다리고 있어요');
    await expect(page.getByTestId('attend-label')).toHaveText('이번 주 출석 0/7일');
    await expect(page.getByTestId('attend-bar')).toHaveAttribute('aria-valuenow', '0');
    await expect(page.getByTestId('parent-word')).toHaveCount(0);
    await expect(page.getByTestId('words-count')).toHaveText('0개');
  });

  test('22: a damaged record does not break the screen', async ({ page }) => {
    await openParent(page, '{broken');
    await expect(page.getByTestId('sum-note')).toHaveText('이번 주 첫 놀이를 기다리고 있어요');
  });
});

test.describe('settings, pass, info', () => {
  test('18 + 25 + 26 + 30: password day, pass status with a disabled box, rows, no support card, child info only nickname and grade', async ({
    page,
  }) => {
    await openParent(page, weekProgress(2));
    await expect(page.getByTestId('password-set-on')).toHaveText('비밀번호 설정일: 2026.11.20');
    await expect(page.getByTestId('pass-status')).toHaveText('무료 체험 중');
    await expect(page.getByTestId('pass-code')).toBeDisabled();
    await expect(page.getByTestId('pass-hint')).toHaveText('준비 중이에요');
    await expect(page.getByTestId('info-row')).toHaveText(['개인정보 처리방침준비 중', '이용 안내준비 중', '문의하기준비 중']);
    await expect(page.getByTestId('app-version')).toContainText('영어한판 v');
    await expect(page.getByTestId('child-info')).toHaveText('콩이 · 4학년');
    const text = await page.getByTestId('parent-screen').innerText();
    expect(text).not.toMatch(/후원|응원|가격|구매|결제/);
  });

  test('12 + 23: changing the grade asks for the password first; wrong stays, right then asks; cancel changes nothing', async ({ page }) => {
    await openParent(page, weekProgress(1));
    await page.getByRole('radio', { name: /^6학년/ }).click();
    await confirmPin(page, '1357'); // wrong
    await expect(page.getByTestId('confirm-message')).toHaveText('다시 해 볼까요?');
    expect(await grade(page)).toBe(4);
    await expect(page.getByText('6학년으로 바꿀까요?')).toHaveCount(0);

    await tapDigits(page, PIN);
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByText('6학년으로 바꿀까요?')).toBeVisible();
    await page.getByRole('button', { name: '그만두기' }).click();
    expect(await grade(page)).toBe(4);

    await page.getByRole('radio', { name: /^6학년/ }).click();
    await confirmPin(page, PIN);
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(page.getByTestId('parent-toast')).toHaveText('바꿨어요');
    expect(await grade(page)).toBe(6);
    await expect(page.getByTestId('child-info')).toHaveText('콩이 · 6학년');
    expect(await stars(page)).toBe(40); // stars and records stay
    await page.getByTestId('parent-exit').click();
    await expect(page.getByTestId('grade-chip')).toHaveAccessibleName('6학년, 학년 바꾸기');
  });

  test('24: the sound switch and the corner mute button are one setting, kept after a reload', async ({ page }) => {
    await openParent(page, null);
    const sw = page.getByTestId('sound-switch');
    await expect(sw).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'false');
    await sw.click();
    await expect(sw).toHaveAttribute('aria-checked', 'false');
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
  });

  test('12 + 18: changing the password needs the old one; the day updates; the new one works, the old one is refused', async ({ page }) => {
    await openParent(page, null);
    await page.getByTestId('change-password').click();
    await confirmPin(page, '1357'); // wrong: nothing opens
    await expect(page.getByTestId('confirm-message')).toHaveText('다시 해 볼까요?');
    await expect(page.getByTestId('password-change')).toHaveCount(0);
    await tapDigits(page, PIN);
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByTestId('password-change')).toBeVisible();
    await waitForSettled(page.getByTestId('password-change'));
    await finishPinSetup(page, '2580');
    await expect(page.getByTestId('parent-toast')).toHaveText('비밀번호를 바꿨어요');
    await expect(page.getByTestId('password-set-on')).toHaveText('비밀번호 설정일: 2026.11.22');
    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await waitForSettled(sheet(page));
    await enterPin(page, PIN); // the old one is refused
    await expect(page.getByTestId('gate-message')).toHaveText('다시 해 볼까요?');
    await enterPin(page, '2580');
    await expect(page.getByTestId('parent-screen')).toBeVisible();
  });
});

test.describe('erase records (PR4)', () => {
  test('12: wrong password and every "그만두기" erase nothing; password + two yeses erase all but profile and password', async ({ page }) => {
    await openParent(page, weekProgress(3));
    await page.getByTestId('clear-records').click();
    await confirmPin(page, '1357');
    await expect(page.getByTestId('confirm-message')).toHaveText('다시 해 볼까요?');
    expect(await stars(page)).toBe(40);
    await page.getByTestId('confirm-cancel').click();
    expect(await stars(page)).toBe(40);

    await page.getByTestId('clear-records').click();
    await confirmPin(page, PIN);
    await expect(page.getByText('학습 기록을 지울까요?')).toBeVisible();
    await page.getByRole('button', { name: '그만두기' }).click();
    expect(await stars(page)).toBe(40);

    await page.getByTestId('clear-records').click();
    await confirmPin(page, PIN);
    await page.getByRole('button', { name: '계속' }).click();
    await expect(page.getByText('정말 지울까요?')).toBeVisible();
    await page.getByRole('button', { name: '그만두기' }).click();
    expect(await stars(page)).toBe(40); // the second question stopped it

    await page.getByTestId('clear-records').click();
    await confirmPin(page, PIN);
    await page.getByRole('button', { name: '계속' }).click();
    await page.getByRole('button', { name: '지우기', exact: true }).click();
    await expect(page.getByTestId('parent-toast')).toHaveText('지웠어요');
    expect(await stars(page)).toBe(0);
    await expect(page.getByTestId('sum-note')).toHaveText('이번 주 첫 놀이를 기다리고 있어요');
    await expect(page.getByTestId('attend-label')).toHaveText('이번 주 출석 0/7일');
    const record = await stored<Record<string, unknown>>(page, PROGRESS_KEY);
    expect(record).toMatchObject({ stars: 0, words: {}, days: {} });
    expect(record).not.toHaveProperty('stickers');
    expect(await stored(page, PROFILE_KEY)).toMatchObject({ profile: { nickname: '콩이' } });
    expect(((await stored<{ pin?: object }>(page, PARENT_KEY)) ?? {}).pin).toBeDefined();
  });
});

test.describe('layout of the parent corner', () => {
  test('29: no overflow, 56px targets, axe clean, screenshot', async ({ page }, testInfo) => {
    await openParent(page, weekProgress(5, true));
    await expect(page.getByTestId('parent-word')).toHaveCount(5);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    const dir = process.env.PARENT_SHOTS_DIR ?? '';
    if (dir !== '') await page.screenshot({ path: `${dir}/parent-${testInfo.project.name}.png`, animations: 'disabled', fullPage: true });
  });
});

test.describe('accessibility of the re-confirm sheets and questions', () => {
  test('29: axe has no critical or serious violations on the password sheet, the new-password sheet and both erase questions', async ({ page }) => {
    await openParent(page, weekProgress(2));

    // re-confirm sheet (grade change)
    await page.getByRole('radio', { name: /^6학년/ }).click();
    await expect(confirmSheet(page)).toBeVisible();
    await waitForSettled(confirmSheet(page));
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await page.getByTestId('confirm-cancel').click();

    // new-password sheet
    await page.getByTestId('change-password').click();
    await confirmPin(page, PIN);
    await expect(page.getByTestId('password-change')).toBeVisible();
    await waitForSettled(page.getByTestId('password-change'));
    await expectNoSeriousA11yViolations(page);
    await page.getByTestId('password-change-cancel').click();

    // erase: re-confirm sheet, then question 1 and question 2
    await page.getByTestId('clear-records').click();
    await expect(confirmSheet(page)).toBeVisible();
    await waitForSettled(confirmSheet(page));
    await expectNoSeriousA11yViolations(page);
    await tapDigits(page, PIN);
    await page.getByTestId('confirm-submit').click();
    const question = page.getByText('학습 기록을 지울까요?');
    await expect(question).toBeVisible();
    await waitForSettled(page.locator('.confirm-card'));
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: '계속' }).click();
    await expect(page.getByText('정말 지울까요?')).toBeVisible();
    await waitForSettled(page.locator('.confirm-card'));
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: '그만두기' }).click();
    expect(await stars(page)).toBe(40);
  });
});

import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, profileJsonV1, progressKey, seed, spoken, startRound, stored, tapToday, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Grade screens (T87, docs/design/grade-screens.md, spec grade-levels H10·H11): the chip on home, the "학년 바꾸기" sheet and
 * the one-time "N학년이 맞아?" question after the storage migration. Setup's six buttons (H1·H2) are in app.spec.ts.
 * Production build, 390×844 and 820×1180; the wide landscape dialog is in grade-landscape.spec.ts.
 */
const BACKUP_KEY = `hanpan:backup:migrated:${PROFILE_KEY}`;
const PROGRESS = JSON.stringify({ v: 1, stars: 42, attendance: { lastDay: '2026-11-21', streak: 4, best: 6 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-20' } });

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

const chip = (page: Page) => page.getByTestId('grade-chip');
const sheet = (page: Page) => page.getByTestId('grade-sheet');
const confirm = (page: Page) => page.getByTestId('grade-confirm');

async function openHome(page: Page, profile: string, progress: string | null = PROGRESS): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profile, ...(progress ? { [progressKey]: progress } : {}) });
  await page.goto('/home');
  await expect(page.getByTestId('home-screen')).toBeVisible();
  await waitForEntrance(page);
}

async function openSheet(page: Page): Promise<void> {
  await chip(page).click();
  await expect(sheet(page)).toBeVisible();
  await waitForSettled(sheet(page));
}

/** The stored profile (v3 keeps `ageBand`, not `grade`); `grade` here is derived from `elem-N` for the assertions. */
const savedGrade = async (page: Page) => {
  const profile = (await stored<{ profile: { ageBand: string; confirmGrade?: true } }>(page, PROFILE_KEY))?.profile;
  if (!profile) return undefined;
  const { ageBand, ...rest } = profile;
  return { ...rest, ageBand, grade: Number(ageBand.replace('elem-', '')) };
};

test.describe('chip and sheet (H11)', () => {
  test('the chip sits under the nickname, is a 56px button named "N학년, 학년 바꾸기", and does not crowd the corner buttons', async ({ page }) => {
    await openHome(page, profileJson(2, '여덟글자별명이'));
    await expect(chip(page)).toHaveAccessibleName('2학년, 학년 바꾸기');
    await expect(chip(page)).toHaveAttribute('aria-haspopup', 'dialog');
    await expect(chip(page)).toContainText('2학년');
    const c = await chip(page).boundingBox();
    const name = await page.getByRole('heading', { level: 1 }).boundingBox();
    const book = await page.getByTestId('sticker-book-button').boundingBox();
    const mute = await page.getByTestId('mute-button').boundingBox();
    if (!c || !name || !book || !mute) throw new Error('no layout');
    expect(c.width).toBeGreaterThanOrEqual(56);
    expect(c.height).toBeGreaterThanOrEqual(56);
    expect(c.y).toBeGreaterThanOrEqual(name.y + name.height - 12); // below the nickname
    const apart = (a: typeof c, b: typeof c) => a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
    expect(apart(c, book)).toBe(true);
    expect(apart(c, mute)).toBe(true);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
  });

  test('2학년 → 5학년: next round is the 5학년 round (12 questions, 4 choices, grade 5 words) and the stars stay', async ({ page }) => {
    await openHome(page, profileJson(2));
    await expect(page.getByTestId('home-star-count')).toHaveText('42');
    await openSheet(page);
    await expect(page.getByRole('dialog', { name: '학년 바꾸기' })).toBeVisible();
    await expect(sheet(page)).toContainText('지금은 2학년이야. 어느 학년으로 바꿀까?');
    await expect(page.getByRole('radio', { name: '2학년' })).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByRole('radio', { name: '2학년' })).toBeFocused();
    await expect(page.getByRole('button', { name: '바꾸기', exact: true })).toBeDisabled();
    await page.getByRole('radio', { name: '5학년' }).click();
    await expect(page.getByRole('radio', { name: '5학년' })).toHaveAttribute('aria-checked', 'true');
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);

    await expect(chip(page)).toHaveAccessibleName('5학년, 학년 바꾸기');
    await expect(chip(page)).toBeFocused();
    await expect(page.locator('html')).toHaveAttribute('data-grade', '5-6');
    await expect(page.getByTestId('home-star-count')).toHaveText('42');
    expect(await savedGrade(page)).toMatchObject({ grade: 5 });
    expect(await stored<{ stars: number }>(page, progressKey)).toMatchObject({ stars: 42 });

    await waitForEntrance(page);
    await tapToday(page);
    await expect(page).toHaveURL(/\/play\/listen\/g5-transport$/);
    await startRound(page);
    await expect(page.locator('[data-dot]')).toHaveCount(12);
    await expect(page.getByTestId('choice')).toHaveCount(4);
    const words = (JSON.parse(readFileSync(new URL('../src/data/packs/g5-transport.json', import.meta.url), 'utf8')) as { words: { word: string }[] }).words.map((w) => w.word);
    const said = await spoken(page);
    expect(said.length).toBeGreaterThan(0);
    for (const s of said) expect(words).toContain(s.text);
  });

  test('"그만두기", Esc and a tap on the backdrop change nothing and give the focus back to the chip', async ({ page }) => {
    await openHome(page, profileJson(4));
    for (const close of [
      async () => page.getByRole('button', { name: '그만두기', exact: true }).click(),
      async () => page.keyboard.press('Escape'),
      async () => page.getByTestId('grade-sheet-scrim').click({ position: { x: 8, y: 8 } }),
    ]) {
      await openSheet(page);
      await page.getByRole('radio', { name: '6학년' }).click();
      await close();
      await expect(sheet(page)).toHaveCount(0);
      await expect(chip(page)).toBeFocused();
      await expect(chip(page)).toHaveAccessibleName('4학년, 학년 바꾸기');
      expect(await savedGrade(page)).toMatchObject({ grade: 4 });
    }
    await expect(page.locator('html')).toHaveAttribute('data-grade', '3-4');
  });

  test('picking the grade you already have keeps "바꾸기" off; picking another and coming back turns it off again', async ({ page }) => {
    await openHome(page, profileJson(3));
    await openSheet(page);
    await expect(page.getByRole('button', { name: '바꾸기', exact: true })).toBeDisabled();
    await page.getByRole('radio', { name: '4학년' }).click();
    await expect(page.getByRole('button', { name: '바꾸기', exact: true })).toBeEnabled();
    await page.getByRole('radio', { name: '3학년' }).click();
    await expect(page.getByRole('button', { name: '바꾸기', exact: true })).toBeDisabled();
  });

  test('the sheet: six 64px buttons 12px apart, 64px "바꾸기", 56px "그만두기", every target 56px, no overflow, axe clean', async ({ page }) => {
    await openHome(page, profileJson(3));
    await openSheet(page);
    const boxes = await page.getByTestId('grade-sheet').getByRole('radio').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }));
    expect(boxes).toHaveLength(6);
    for (const b of boxes) expect(b.height).toBeGreaterThanOrEqual(63.5);
    const [a, b, , d] = boxes;
    if (!a || !b || !d) throw new Error('no layout');
    expect(b.x - (a.x + a.width)).toBeCloseTo(12, 0);
    expect(d.y - (a.y + a.height)).toBeCloseTo(12, 0);
    const change = await page.getByRole('button', { name: '바꾸기', exact: true }).boundingBox();
    const cancel = await page.getByRole('button', { name: '그만두기', exact: true }).boundingBox();
    expect(change?.height ?? 0).toBeGreaterThanOrEqual(63.5);
    expect(cancel?.height ?? 0).toBeGreaterThanOrEqual(55.5);
    const box = await sheet(page).boundingBox();
    const viewport = page.viewportSize();
    if (!box || !viewport) throw new Error('no layout');
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 0.5);
    expect(box.width).toBeLessThanOrEqual(520.5);
    await expect(sheet(page)).toContainText('별과 기록은 그대로야');
    await expect(sheet(page).locator('.grade-now')).toHaveText('지금');
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('radio', { name: '5학년' }).click();
    await expectNoSeriousA11yViolations(page);
  });

  test('5~6학년 wording is polite, 1~4학년 casual', async ({ page }) => {
    await openHome(page, profileJson(6));
    await openSheet(page);
    await expect(sheet(page)).toContainText('지금은 6학년입니다. 학년을 바꿀까요?');
    await expect(sheet(page)).toContainText('별과 기록은 그대로예요');
  });

  test('a change inside the same mood group keeps the mascot size; crossing groups swaps it after the sheet is gone', async ({ page }) => {
    await openHome(page, profileJson(1));
    const mascot = () => page.locator('.home-mascot .mascot').evaluate((el) => el.getBoundingClientRect().width);
    expect(await mascot()).toBeCloseTo(96, 0);
    await openSheet(page);
    await page.getByRole('radio', { name: '2학년' }).click();
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(chip(page)).toHaveAccessibleName('2학년, 학년 바꾸기');
    await expect(page.locator('html')).toHaveAttribute('data-grade', '1-2');
    expect(await mascot()).toBeCloseTo(96, 0);

    await openSheet(page);
    await page.getByRole('radio', { name: '3학년' }).click();
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-grade', '3-4');
    await expect.poll(mascot).toBeCloseTo(80, 0);
    await waitForSettled(page.locator('.home-mascot-fade'));
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('the sheet opens and closes with a fade only; a change still applies', async ({ page }) => {
    await openHome(page, profileJson(2));
    await chip(page).click();
    await expect(sheet(page)).toBeVisible();
    await expect.poll(() => sheet(page).evaluate((el) => getComputedStyle(el).transform)).toMatch(/^(none|matrix\(1, 0, 0, 1, 0, 0\))$/);
    await page.getByRole('radio', { name: '6학년' }).click();
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(chip(page)).toHaveAccessibleName('6학년, 학년 바꾸기');
    await expect(page.locator('html')).toHaveAttribute('data-grade', '5-6');
  });
});

test.describe('the one-time question after the migration (H10)', () => {
  test('3-4 saved by the older app becomes 4학년, the question appears once, "맞아요" ends it for good', async ({ page }) => {
    await openHome(page, profileJsonV1('3-4'));
    await expect(chip(page)).toHaveAccessibleName('4학년, 학년 바꾸기');
    await expect(confirm(page)).toBeVisible({ timeout: 5000 });
    await waitForSettled(confirm(page));
    await expect(page.getByRole('dialog', { name: '4학년이 맞아?' })).toBeVisible();
    await expect(confirm(page)).toContainText('4학년 단어로 놀 거야. 다르면 바꿀 수 있어!');
    await expect(chip(page)).toHaveAttribute('data-highlight', 'true');
    await expect(page.getByRole('button', { name: '맞아요' })).toBeFocused();
    for (const name of ['맞아요', '바꿀래요']) {
      const b = await page.getByRole('button', { name }).boundingBox();
      expect(b?.height ?? 0).toBeGreaterThanOrEqual(55.5);
      expect(b?.width ?? 0).toBeGreaterThanOrEqual(56);
    }
    await expectNoSeriousA11yViolations(page);

    // the backdrop and Esc do not answer it
    await page.getByTestId('grade-confirm-scrim').click({ position: { x: 6, y: 6 } });
    await page.keyboard.press('Escape');
    await expect(confirm(page)).toBeVisible();
    expect(await savedGrade(page)).toMatchObject({ grade: 4, confirmGrade: true });
    expect(await page.evaluate((k) => localStorage.getItem(k), BACKUP_KEY)).not.toBeNull();

    await page.getByRole('button', { name: '맞아요' }).click();
    await expect(confirm(page)).toHaveCount(0);
    await expect(chip(page)).toHaveAttribute('data-highlight', 'false');
    const saved = await savedGrade(page);
    expect(saved?.grade).toBe(4);
    expect(saved?.confirmGrade).toBeUndefined();
    expect(await page.evaluate((k) => localStorage.getItem(k), BACKUP_KEY)).toBeNull(); // T108: the backup goes with the answer
    expect(await stored<{ stars: number }>(page, progressKey)).toMatchObject({ stars: 42 });

    await page.reload();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await waitForEntrance(page);
    await page.waitForTimeout(1800); // longer than the delay before the question would show
    await expect(confirm(page)).toHaveCount(0);
  });

  test('1-2 → 2학년 and 5-6 → 6학년 (polite wording); an unknown saved value is 3학년', async ({ page }) => {
    await openHome(page, profileJsonV1('1-2'));
    await expect(confirm(page)).toBeVisible({ timeout: 5000 });
    await expect(page.getByRole('dialog', { name: '2학년이 맞아?' })).toBeVisible();
    await page.getByRole('button', { name: '맞아요' }).click();
    await expect(confirm(page)).toHaveCount(0);

    await page.evaluate((k) => {
      localStorage.setItem(k, JSON.stringify({ v: 1, profile: { id: 'e2e-1', nickname: '콩이', grade: '5-6', createdAt: '2026-11-22T00:00:00.000Z' } }));
    }, PROFILE_KEY);
    await page.reload();
    await expect(page.getByRole('dialog', { name: '6학년이 맞나요?' })).toBeVisible({ timeout: 5000 });
    await expect(confirm(page)).toContainText('6학년 단어로 시작해요. 다르면 바꿀 수 있어요.');
  });

  test('an unknown saved value becomes 3학년', async ({ page }) => {
    await openHome(page, profileJsonV1('banana'));
    await expect(page.getByRole('dialog', { name: '3학년이 맞아?' })).toBeVisible({ timeout: 5000 });
    await expect(chip(page)).toHaveAccessibleName('3학년, 학년 바꾸기');
  });

  test('"바꿀래요" turns the question into the sheet; changing saves the new grade and ends the question', async ({ page }) => {
    await openHome(page, profileJsonV1('3-4'));
    await expect(confirm(page)).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: '바꿀래요' }).click();
    await expect(sheet(page)).toBeVisible();
    await expect(confirm(page)).toHaveCount(0);
    await waitForSettled(sheet(page));
    await page.getByRole('radio', { name: '5학년' }).click();
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    await expect(chip(page)).toHaveAccessibleName('5학년, 학년 바꾸기');
    const saved = await savedGrade(page);
    expect(saved?.grade).toBe(5);
    expect(saved?.confirmGrade).toBeUndefined();
    expect(await page.evaluate((k) => localStorage.getItem(k), BACKUP_KEY)).toBeNull();
    await page.reload();
    await waitForEntrance(page);
    await page.waitForTimeout(1800);
    await expect(confirm(page)).toHaveCount(0);
  });

  test('"바꿀래요" then "그만두기" keeps the grade but still counts as answered', async ({ page }) => {
    await openHome(page, profileJsonV1('3-4'));
    await expect(confirm(page)).toBeVisible({ timeout: 5000 });
    await page.getByRole('button', { name: '바꿀래요' }).click();
    await expect(sheet(page)).toBeVisible();
    await page.getByRole('button', { name: '그만두기', exact: true }).click();
    await expect(sheet(page)).toHaveCount(0);
    const saved = await savedGrade(page);
    expect(saved?.grade).toBe(4);
    expect(saved?.confirmGrade).toBeUndefined();
    await page.reload();
    await waitForEntrance(page);
    await page.waitForTimeout(1800);
    await expect(confirm(page)).toHaveCount(0);
    await expect(sheet(page)).toHaveCount(0);
  });

  test('a profile that was never migrated gets no question', async ({ page }) => {
    await openHome(page, profileJson(4));
    await page.waitForTimeout(1800);
    await expect(confirm(page)).toHaveCount(0);
    await expect(chip(page)).toHaveAttribute('data-highlight', 'false');
  });
});

test.describe('sticker book by grade', () => {
  const book = (page: Page) => page.getByTestId('sticker-cell');
  const ids = async (page: Page) => {
    await expect(book(page).first()).toBeVisible();
    await waitForSettled(page.getByTestId('sticker-grid'));
    return book(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-id') ?? ''));
  };

  test('empty slots show only this grade; earned stickers of other grades stay; moving up adds new empty slots', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson(4),
      [progressKey]: JSON.stringify({ v: 1, stars: 5, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {}, stickers: { 'pack-animals': '2026-11-20' } }),
    });
    await page.goto('/stickers');
    await waitForEntrance(page);
    let listed = await ids(page);
    expect(listed).toContain('pack-animals'); // grade 1 pack, earned: stays
    expect(listed).toContain('pack-places'); // grade 4 pack, empty: shown
    for (const other of ['pack-food', 'pack-weather', 'pack-jobs', 'pack-nature', 'pack-town', 'pack-school', 'pack-colors']) expect(listed).not.toContain(other);
    await expect(page.getByTestId('book-empty-note')).toHaveText(/^4학년 스티커 \d칸이 비어 있어요$/);
    const before = listed.length;
    await expect(page.getByTestId('sticker-progress')).toContainText(`1 / ${String(before)}`);

    // 4학년 → 5학년: the grade 4 empty slot goes, grade 5 ones come, the earned one stays
    await page.evaluate((k) => {
      localStorage.setItem(k, JSON.stringify({ v: 2, profile: { id: 'e2e-1', nickname: '콩이', grade: 5, createdAt: '2026-11-22T00:00:00.000Z' } }));
    }, PROFILE_KEY);
    await page.reload();
    await waitForEntrance(page);
    listed = await ids(page);
    expect(listed).toContain('pack-animals');
    expect(listed).toContain('pack-jobs');
    expect(listed).not.toContain('pack-places');
    await expectNoSeriousA11yViolations(page);
  });
});

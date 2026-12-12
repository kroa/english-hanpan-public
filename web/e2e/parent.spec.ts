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
  tapDigits,
  trackApi,
  waitForSettled,
} from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * Parent corner PR2 (docs/specs/parent-corner.md 9절, 번호는 새 명세 기준): password setup, the gate sheet, the guarded /parent
 * route, the 3-wrong lock and the 24-hour reset request. The body of /parent is only a placeholder here (PR3).
 * Clock fixed at NOON (2026-11-22 12:00 KST). Production build, 390x844 and 820x1180.
 */
const HOUR = 3_600_000;
const allStorage = (page: Page) =>
  page.evaluate(() => {
    const dump = (s: Storage) => Object.keys(s).map((k) => `${k}=${s.getItem(k) ?? ''}`).join('\n');
    return `${dump(localStorage)}\n${dump(sessionStorage)}`;
  });
const sheet = (page: Page) => page.getByTestId('parent-gate');
const entry = (page: Page) => page.getByTestId('parent-entry');
const parentRecord = (page: Page) =>
  page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as Record<string, unknown> | null, PARENT_KEY);

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function openHome(page: Page, parent: string | null): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson('3-4'), ...(parent ? { [PARENT_KEY]: parent } : {}) });
  await page.goto('/home');
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

async function openSheet(page: Page): Promise<void> {
  await entry(page).click();
  await expect(sheet(page)).toBeVisible();
  await waitForSettled(sheet(page));
}

async function enterPin(page: Page, pin: string): Promise<void> {
  await tapDigits(page, pin);
  await page.getByTestId('gate-submit').click();
}

test.describe('password setup', () => {
  test('1: a new install ends setup with the password step; two different entries are sent back', async ({ page }) => {
    const api = trackApi(page);
    await page.goto('/');
    await page.getByLabel('별명').fill('콩이');
    await page.getByRole('radio', { name: '2학년' }).click();
    await page.getByRole('button', { name: '시작하기!' }).click();
    await expect(page.getByText('부모님이 비밀번호를 정해 주세요')).toBeVisible();
    await expect(page.getByTestId('pin-setup')).toHaveAttribute('data-stage', 'first');
    await expect(page.getByText('앱 데이터를 지우면 비밀번호도 새로 정해야 해요.')).toBeVisible();
    expect(await page.evaluate((k) => localStorage.getItem(k), PROFILE_KEY)).toBeNull(); // nothing saved before the last step
    await waitForSettled(page.getByTestId('pin-setup'));

    await tapDigits(page, PIN);
    await page.getByTestId('pin-setup-next').click();
    await expect(page.getByTestId('pin-setup')).toHaveAttribute('data-stage', 'confirm');
    await tapDigits(page, '1357');
    await page.getByTestId('pin-setup-next').click();
    await expect(page.getByTestId('pin-setup-message')).toHaveText('다시 입력해 주세요');
    await expect(page.getByTestId('pin-setup')).toHaveAttribute('data-stage', 'first');

    await finishPinSetup(page);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    expect(api).toEqual([]);
  });

  test('1: an easy number is only hinted, never blocked', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('별명').fill('콩이');
    await page.getByRole('radio', { name: '2학년' }).click();
    await page.getByRole('button', { name: '시작하기!' }).click();
    await waitForSettled(page.getByTestId('pin-setup'));
    await tapDigits(page, '1111');
    await expect(page.getByText('쉬운 번호예요.')).toBeVisible();
    await expect(page.getByTestId('pin-setup-next')).toBeEnabled();
    await page.getByTestId('pin-setup-next').click();
    await expect(page.getByTestId('pin-setup')).toHaveAttribute('data-stage', 'confirm');
  });

  test('3: storage holds salt, hash, iterations and the day, never the digits', async ({ page }) => {
    await page.goto('/');
    await page.getByLabel('별명').fill('콩이');
    await page.getByRole('radio', { name: '2학년' }).click();
    await page.getByRole('button', { name: '시작하기!' }).click();
    await finishPinSetup(page);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    const record = await parentRecord(page);
    expect(Object.keys(record?.pin as object).sort()).toEqual(['hash', 'iterations', 'salt', 'setOn']);
    expect(record?.pin).toMatchObject({ setOn: '2026-11-22', iterations: 100000 });
    const all = await allStorage(page);
    expect(all).not.toContain(PIN);
  });

  test('2: an existing profile without a password gets the create step first, then /parent opens', async ({ page }) => {
    await openHome(page, null);
    await openSheet(page);
    await expect(sheet(page)).toHaveAttribute('data-mode', 'create');
    await expect(page.getByRole('heading', { name: '비밀번호를 만들어 주세요' })).toBeVisible();
    await finishPinSetup(page);
    await expect(page).toHaveURL(/\/parent$/);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    expect(await parentRecord(page)).toMatchObject({ pin: { setOn: '2026-11-22' } });
  });
});

test.describe('gate sheet', () => {
  test('4 + 5: a small lock with a 56px touch area; the sheet shows 4 hidden dots, a pad and the notice, no "동의"', async ({ page }) => {
    await openHome(page, await parentJson());
    const box = await entry(page).boundingBox();
    expect(box?.width).toBeGreaterThanOrEqual(56);
    expect(box?.height).toBeGreaterThanOrEqual(56);
    await expect(entry(page)).toHaveAccessibleName('부모님');
    await openSheet(page);
    await expect(page.locator('.pin-dot')).toHaveCount(4);
    await expect(page.getByRole('group', { name: '숫자 키패드' }).getByRole('button')).toHaveCount(11);
    await expect(page.getByTestId('gate-notice')).toHaveText(
      '보호자 확인·동의 절차가 아니에요. 아이가 실수로 들어오는 것을 막는 잠금이에요.',
    );
    await expect(page.getByRole('button', { name: '확인', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: '닫기' })).toBeVisible();
    // The words "동의" appears only inside the sentence that says this is NOT a consent step.
    expect((await page.locator('body').innerText()).replaceAll('동의 절차가 아니에요', '')).not.toContain('동의');
    await expect(page.getByRole('button', { name: /동의/ })).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('6: the right password opens /parent with the summary area', async ({ page }) => {
    const api = trackApi(page);
    await openHome(page, await parentJson());
    await openSheet(page);
    await enterPin(page, PIN);
    await expect(page).toHaveURL(/\/parent$/);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    await expect(page.getByTestId('parent-gate')).toHaveCount(0);
    await expect(page.getByTestId('parent-toast')).toHaveCount(0); // no reset was waiting: no notice
    expect(api).toEqual([]);
  });

  test('7: a wrong password shakes softly with "다시 해 볼까요?" and nothing opens', async ({ page }) => {
    await openHome(page, await parentJson());
    await openSheet(page);
    await enterPin(page, '1357');
    await expect(page.getByTestId('gate-message')).toHaveText('다시 해 볼까요?');
    await expect(sheet(page)).toBeVisible(); // the URL is /parent already (ADR 0015 5절), but only the sheet is drawn
    await expect(page.getByTestId('parent-summary')).toHaveCount(0);
    await expect(page.getByTestId('pin-dots').locator('[data-filled="true"]')).toHaveCount(0);
    await expect(page.getByText('틀렸')).toHaveCount(0);
  });

  test('8: three wrong in a row lock for 30 seconds; the right password is refused until then; the lock survives a reload', async ({
    page,
  }) => {
    await openHome(page, await parentJson());
    await openSheet(page);
    for (const wrong of ['1357', '2468', '9753']) await enterPin(page, wrong);
    await expect(sheet(page)).toHaveAttribute('data-locked', 'true');
    await expect(page.getByTestId('gate-message')).toHaveText('30초 뒤에 다시 해 볼 수 있어요');
    expect(await parentRecord(page)).toMatchObject({ lock: { wrong: 3, lockedUntil: NOON.getTime() + 30_000 } });
    await expect(page.getByTestId('gate-submit')).toBeDisabled();

    // 29 seconds later: still locked, digits are refused.
    await setFixedTime(page, new Date(NOON.getTime() + 29_000));
    await expect(page.getByTestId('gate-message')).toHaveText('1초 뒤에 다시 해 볼 수 있어요');
    await expect(page.getByRole('group', { name: '숫자 키패드' }).getByRole('button', { name: '4', exact: true })).toBeDisabled();

    // A restart does not give the pad back.
    await page.reload();
    await expect(sheet(page)).toHaveAttribute('data-locked', 'true');

    // 30 seconds: open again, and the right password works.
    await setFixedTime(page, new Date(NOON.getTime() + 30_000));
    await expect(sheet(page)).toHaveAttribute('data-locked', 'false');
    await enterPin(page, PIN);
    await expect(page.getByTestId('parent-summary')).toBeVisible(); // the URL was /parent all along: wait for the content
    expect((await parentRecord(page))?.lock).toBeUndefined();
  });

  test('9: opening /parent by address shows the sheet first and no summary or settings', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4'), [PARENT_KEY]: await parentJson() });
    await page.goto('/parent');
    await expect(sheet(page)).toBeVisible();
    await expect(page).toHaveURL(/\/parent$/);
    await expect(page.getByTestId('parent-summary')).toHaveCount(0);
    await expect(page.getByTestId('parent-screen')).toHaveCount(0);
    await page.getByTestId('gate-close').click();
    await expect(page).toHaveURL(/\/home$/);
  });

  test('10 + 11: leaving or reloading asks again; the pass and the count are not stored', async ({ page }) => {
    await openHome(page, await parentJson());
    await openSheet(page);
    await enterPin(page, PIN);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    const kept = await allStorage(page);
    expect(kept).not.toMatch(/passed|open|gate/i);
    expect(await parentRecord(page)).not.toHaveProperty('passedAt');

    await page.getByTestId('parent-exit').click();
    await expect(page).toHaveURL(/\/home$/);
    await openSheet(page);
    await expect(page.getByTestId('parent-summary')).toHaveCount(0);
    await enterPin(page, PIN);
    await expect(page.getByTestId('parent-summary')).toBeVisible();

    await page.reload();
    await expect(sheet(page)).toBeVisible();
    await expect(page.getByTestId('parent-summary')).toHaveCount(0);
  });

  test('10: ten minutes after the pass the content closes again (clock moved, then the screen looks again)', async ({ page }) => {
    await openHome(page, await parentJson());
    await openSheet(page);
    await enterPin(page, PIN);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    await setFixedTime(page, new Date(NOON.getTime() + 10 * 60_000 - 1));
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    await setFixedTime(page, new Date(NOON.getTime() + 10 * 60_000));
    await page.evaluate(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await expect(page.getByTestId('parent-summary')).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
  });
});

test.describe('forgot the password', () => {
  test('13 + 15 + 16: asking stores the time, home shows one wordless dot, the right password cancels it', async ({ page }) => {
    await openHome(page, await parentJson());
    await expect(page.getByTestId('parent-reset-dot')).toHaveCount(0);
    await openSheet(page);
    await page.getByTestId('gate-forgot').click();
    await expect(page.getByTestId('gate-reset-note')).toContainText('재설정을 접수했어요');
    expect(await parentRecord(page)).toMatchObject({ resetAt: NOON.getTime() });
    await expect(sheet(page)).toHaveAttribute('data-mode', 'enter'); // the new password stays blocked

    await page.getByTestId('gate-close').click();
    await expect(page).toHaveURL(/\/home$/);
    const dot = page.getByTestId('parent-reset-dot');
    await expect(dot).toBeVisible();
    expect(((await dot.innerText()) || '').trim()).toBe(''); // no words, time or date
    expect(await page.getByTestId('home-screen').innerText()).not.toMatch(/재설정|대기|\d+시간/);

    await openSheet(page);
    await enterPin(page, PIN);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    await expect(page.getByTestId('parent-toast')).toHaveText('비밀번호 재설정 요청을 취소했어요'); // 16: said once
    const after = await parentRecord(page);
    expect(after).not.toHaveProperty('resetAt');
    expect(after).not.toHaveProperty('lock');
    expect(after?.pin).toBeDefined();
    await page.getByTestId('parent-exit').click();
    await expect(page.getByTestId('parent-reset-dot')).toHaveCount(0);

    // Entering again: nothing is waiting any more, so the notice does not come back.
    await openSheet(page);
    await enterPin(page, PIN);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    await expect(page.getByTestId('parent-toast')).toHaveCount(0);
  });

  test('14: 23h59m after the request the new password is still blocked; at 24h it opens, records stay', async ({ page }) => {
    const ask = NOON.getTime() - 24 * HOUR + 60_000; // 23h59m ago
    const record = JSON.parse(await parentJson()) as Record<string, unknown>;
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      [PARENT_KEY]: JSON.stringify({ ...record, resetAt: ask }),
      'hanpan:v1:progress:e2e-1': JSON.stringify({
        v: 1,
        stars: 7,
        attendance: { lastDay: '2026-11-21', streak: 1, best: 1 },
        words: {},
        days: {},
      }),
    });
    await page.goto('/home');
    await openSheet(page);
    await expect(sheet(page)).toHaveAttribute('data-mode', 'enter');
    await expect(page.getByTestId('gate-reset-note')).toContainText('1분 뒤부터');

    await setFixedTime(page, new Date(NOON.getTime() + 60_000)); // exactly 24h after the request
    await page.goto('/home');
    await openSheet(page);
    await expect(sheet(page)).toHaveAttribute('data-mode', 'recreate');
    await expect(page.getByRole('heading', { name: '새 비밀번호를 만들어 주세요' })).toBeVisible();
    await finishPinSetup(page, '2580');
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    const after = await parentRecord(page);
    expect(after).not.toHaveProperty('resetAt');
    expect(after?.pin).not.toEqual(record.pin);
    // 17: the learning record is untouched.
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('hanpan:v1:progress:e2e-1') ?? '{}') as { stars: number })).toMatchObject({
      stars: 7,
    });
  });
});

test.describe('child screens', () => {
  test('27: the home screen never mentions price, buying or support', async ({ page }) => {
    await openHome(page, await parentJson());
    const text = await page.getByTestId('home-screen').innerText();
    expect(text).not.toMatch(/가격|구매|결제|후원|응원|원\b/);
  });

  test('28 + 29: the sheet fits both viewports with nothing overflowing', async ({ page }, testInfo) => {
    await openHome(page, await parentJson());
    const shots = process.env.PARENT_SHOTS_DIR ?? '';
    if (shots !== '') {
      await waitForSettled(page.getByTestId('grade-chip'));
      await page.screenshot({ path: `${shots}/home-${testInfo.project.name}.png`, animations: 'disabled' });
    }
    await openSheet(page);
    const viewport = page.viewportSize();
    const box = await sheet(page).boundingBox();
    expect(box && viewport && box.y >= 0 && box.y + box.height <= viewport.height + 1).toBe(true);
    await expectNoHorizontalScroll(page);
    const dir = process.env.PARENT_SHOTS_DIR ?? '';
    if (dir !== '') await page.screenshot({ path: `${dir}/gate-${testInfo.project.name}.png`, animations: 'disabled' });
  });
});

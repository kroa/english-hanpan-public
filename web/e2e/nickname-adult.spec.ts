import type { Page } from '@playwright/test';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PARENT_KEY, PIN, PROFILE_ID, PROFILE_KEY, fakeSpeech, finishPinSetup, parentJson, profileJson, seed, stored, tapDigits, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations } from './helpers';

/** Nickname change, adult "내 설정" without the parent check, and the parent password for a new teen/adult profile. */

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

const profileV3 = (ageBand: string, nickname = '하늘') =>
  JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname, ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });
const savedProfile = async (page: Page) => (await stored<{ v: number; profile: Record<string, unknown> }>(page, PROFILE_KEY))?.profile;

async function unlock(page: Page): Promise<void> {
  await page.goto('/parent');
  await expect(page.getByTestId('parent-gate')).toBeVisible();
  await waitForSettled(page.getByTestId('parent-gate'));
  await tapDigits(page, PIN);
  await page.getByTestId('gate-submit').click();
  await expect(page.getByTestId('parent-screen')).toBeVisible();
  await waitForSettled(page.getByTestId('parent-summary'));
}

async function changeNick(page: Page, value: string): Promise<void> {
  await page.getByLabel('별명 바꾸기').fill(value);
  await page.getByTestId('nickname-save').click();
}

test.describe('nickname change', () => {
  test('elementary: after the parent check, with the real-name notice; only nickname changes', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(4), [PARENT_KEY]: await parentJson() });
    await unlock(page);
    const form = page.getByTestId('nickname-settings');
    await expect(form).toContainText('실명은 쓰지 마세요');
    const before = await savedProfile(page);
    await changeNick(page, '  별이  ');
    await expect(page.getByTestId('parent-toast')).toHaveText('별명을 바꿨어요');
    const after = await savedProfile(page);
    expect(after?.nickname).toBe('별이');
    expect({ ...after, nickname: before?.nickname }).toEqual(before);
    expect(Object.keys(after ?? {}).sort()).toEqual(['ageBand', 'createdAt', 'id', 'nickname']);
    await expect(page.getByTestId('child-info')).toContainText('별이');
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('empty and 9 characters are refused with a message and nothing is saved; 8 is fine', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(4), [PARENT_KEY]: await parentJson() });
    await unlock(page);
    await changeNick(page, '   ');
    await expect(page.getByTestId('nickname-error')).toHaveText('별명을 적어 주세요');
    expect((await savedProfile(page))?.nickname).toBe('콩이');
    await changeNick(page, '123456789');
    await expect(page.getByTestId('nickname-error')).toHaveText('별명은 8글자까지예요');
    expect((await savedProfile(page))?.nickname).toBe('콩이');
    await changeNick(page, '12345678');
    await expect(page.getByTestId('parent-toast')).toHaveText('별명을 바꿨어요');
    await expect(page.getByTestId('nickname-error')).toHaveText('');
    expect((await savedProfile(page))?.nickname).toBe('12345678');
  });

  test('middle and high: own nickname change sits behind the parent check', async ({ page }) => {
    for (const band of ['middle', 'high']) {
      await seed(page, { [PROFILE_KEY]: profileV3(band), [PARENT_KEY]: await parentJson() });
      await page.goto('/parent');
      await expect(page.getByTestId('parent-gate')).toBeVisible();
      await expect(page.getByTestId('nickname-settings')).toHaveCount(0);
      await tapDigits(page, PIN);
      await page.getByTestId('gate-submit').click();
      await waitForSettled(page.getByTestId('parent-summary'));
      await changeNick(page, '바다');
      await expect(page.getByTestId('parent-toast')).toHaveText('별명을 바꿨어요');
      expect((await savedProfile(page))?.nickname).toBe('바다');
    }
  });
});

test.describe('adult settings', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileV3('adult'), [PARENT_KEY]: await parentJson() });
  });

  test('opens with no parent check, says "내 설정", handles nickname, pass code and report; no parent wording', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByTestId('teen-home')).toBeVisible();
    await expect(page.getByTestId('parent-entry')).toHaveAccessibleName('내 설정');
    await page.getByTestId('parent-entry').click();
    await expect(page).toHaveURL(/\/parent$/);
    await expect(page.getByTestId('parent-gate')).toHaveCount(0);
    await expect(page.getByTestId('parent-screen')).toBeVisible();
    await waitForSettled(page.getByTestId('parent-summary'));
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('내 설정');
    await expect(page.getByTestId('nickname-settings')).toBeVisible();
    await expect(page.getByTestId('band-picker')).toHaveCount(0);
    await expect(page.getByText('비밀번호 바꾸기')).toHaveCount(0);
    await expect(page.getByTestId('parent-summary')).toBeVisible();
    await expect(page.getByTestId('parent-screen').getByRole('link')).toHaveCount(0);
    await changeNick(page, '구름');
    await expect(page.getByTestId('parent-toast')).toHaveText('별명을 바꿨어요');
    expect((await savedProfile(page))?.nickname).toBe('구름');
    expect((await savedProfile(page))?.ageBand).toBe('adult');
    await expect(page.getByTestId('parent-gate')).toHaveCount(0);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('has no way to the parent gate or the parent screen of an elementary child', async ({ page }) => {
    await page.goto('/parent');
    await expect(page.getByTestId('parent-screen')).toBeVisible();
    await waitForSettled(page.getByTestId('parent-summary'));
    const screen = page.getByTestId('parent-screen');
    await expect(screen.getByRole('button', { name: /초등|학년|부모/ })).toHaveCount(0);
    await expect(page.getByTestId('pin-confirm')).toHaveCount(0);
    await expect(page.getByRole('radio')).toHaveCount(0);
    await expect(screen).not.toContainText('부모');
    // the only way out is home; no gate appears on the way
    await page.getByTestId('parent-exit').click();
    await expect(page.getByTestId('teen-home')).toBeVisible();
    await expect(page.getByTestId('parent-gate')).toHaveCount(0);
  });
});

test.describe('the parent check stays for the others', () => {
  test('elementary and middle/high see the gate on /parent; a wrong password does not open it', async ({ page }) => {
    for (const profile of [profileJson(3), profileV3('middle'), profileV3('high')]) {
      await seed(page, { [PROFILE_KEY]: profile, [PARENT_KEY]: await parentJson() });
      await page.goto('/parent');
      await expect(page.getByTestId('parent-gate')).toBeVisible();
      await waitForSettled(page.getByTestId('parent-gate'));
      await tapDigits(page, '0000');
      await page.getByTestId('gate-submit').click();
      await expect(page.getByTestId('parent-screen')).toHaveCount(0);
    }
  });
});

test.describe('a new profile on a device that already has a parent password', () => {
  async function fillSetup(page: Page, label: '초등' | '중학' | '고등' | '성인'): Promise<void> {
    await page.goto('/');
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    await waitForEntrance(page);
    await page.getByLabel('별명').fill('하늘');
    await page.getByTestId('band-picker').getByRole('button', { name: label }).click();
    await page.getByRole('button', { name: '시작하기!' }).click();
  }

  for (const [label, band] of [['중학', 'middle'], ['고등', 'high'], ['성인', 'adult']] as const) {
    test(`${label}: needs the existing password; a wrong one makes no profile, the right one does`, async ({ page }) => {
      await seed(page, { [PARENT_KEY]: await parentJson() });
      await fillSetup(page, label);
      const sheet = page.getByTestId('pin-confirm');
      await expect(sheet).toBeVisible();
      await waitForSettled(sheet);
      await expect(page.getByTestId('pin-setup')).toHaveCount(0);
      await tapDigits(page, '0000');
      await page.getByTestId('confirm-submit').click();
      await expect(page.getByTestId('confirm-message')).not.toHaveText('');
      expect(await savedProfile(page)).toBeUndefined();
      await expect(page).not.toHaveURL(/\/home$/);
      await waitForSettled(sheet);
      await tapDigits(page, PIN);
      await page.getByTestId('confirm-submit').click();
      await expect(page).toHaveURL(/\/home$/);
      expect((await savedProfile(page))?.ageBand).toBe(band);
    });

    test(`${label}: cancelling the password check makes no profile`, async ({ page }) => {
      await seed(page, { [PARENT_KEY]: await parentJson() });
      await fillSetup(page, label);
      await waitForSettled(page.getByTestId('pin-confirm'));
      await page.getByTestId('confirm-cancel').click();
      await expect(page.getByTestId('pin-confirm')).toHaveCount(0);
      await expect(page.getByTestId('setup-screen')).toBeVisible();
      expect(await savedProfile(page)).toBeUndefined();
    });
  }

  test('elementary keeps the normal flow: the password step, no confirm sheet', async ({ page }) => {
    await seed(page, { [PARENT_KEY]: await parentJson() });
    await page.goto('/');
    await waitForEntrance(page);
    await page.getByLabel('별명').fill('하늘');
    await page.getByRole('radio', { name: /3/ }).first().click();
    await page.getByRole('button', { name: '시작하기!' }).click();
    await expect(page.getByTestId('pin-setup')).toBeVisible();
    await expect(page.getByTestId('pin-confirm')).toHaveCount(0);
  });

  test('first setup of an adult on a fresh device still makes the parent password', async ({ page }) => {
    await fillSetup(page, '성인');
    await finishPinSetup(page);
    await expect(page).toHaveURL(/\/home$/);
    expect((await savedProfile(page))?.ageBand).toBe('adult');
  });
});

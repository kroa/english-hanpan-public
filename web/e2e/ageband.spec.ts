import type { Page } from '@playwright/test';
import { expect, test, setFixedTime, waitForEntrance } from './fixtures';
import { NOON, PARENT_KEY, PIN, PROFILE_ID, PROFILE_KEY, fakeSpeech, finishPinSetup, parentJson, profileJson, seed, stored, tapDigits, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/** Age band choice (T166b): first-run buttons, the dashboard home of middle/high/adult, and the parent-only change. */

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

const profileV3 = (ageBand: string, nickname = '하늘') =>
  JSON.stringify({ v: 3, profile: { id: PROFILE_ID, nickname, ageBand, createdAt: '2026-11-22T00:00:00.000Z' } });
const savedBand = async (page: Page) => (await stored<{ v: number; profile: { ageBand: string } }>(page, PROFILE_KEY))?.profile.ageBand;
const html = (page: Page) => page.locator('html');

async function createWithBand(page: Page, label: '중학' | '고등' | '성인'): Promise<void> {
  await page.goto('/');
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await waitForEntrance(page);
  await page.getByLabel('별명').fill('하늘');
  await page.getByTestId('band-picker').getByRole('button', { name: label }).click();
  await page.getByRole('button', { name: '시작하기!' }).click();
  await finishPinSetup(page);
  await expect(page).toHaveURL(/\/home$/);
}

test.describe('first-run setup', () => {
  test('four age buttons; elementary is the default and shows the six grades; no age number or birth date is asked', async ({ page }) => {
    await page.goto('/');
    await waitForEntrance(page);
    const picker = page.getByTestId('band-picker');
    await expect(picker.getByRole('button')).toHaveText(['초등', '중학', '고등', '성인']);
    await expect(picker.getByRole('button', { name: '초등' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('radio')).toHaveCount(6);
    await expect(page.locator('input')).toHaveCount(1); // the nickname only
    await expect(page.locator('input[type="date"], input[type="number"]')).toHaveCount(0);
    await picker.getByRole('button', { name: '중학' }).click();
    await expect(picker.getByRole('button', { name: '중학' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('radio')).toHaveCount(0); // grade buttons are for elementary only
    await expectNoSeriousA11yViolations(page);
  });

  for (const [label, band] of [['중학', 'middle'], ['고등', 'high'], ['성인', 'adult']] as const) {
    test(`${label} profile: saved as v3 ageBand "${band}" (nickname and band only), home becomes the dashboard`, async ({ page }) => {
      await createWithBand(page, label);
      await expect(page.getByTestId('teen-home')).toBeVisible();
      await expect(page.getByTestId('home-screen')).toHaveCount(0);
      await expect(html(page)).toHaveClass(/theme-teen/);
      await expect(page.getByTestId('teen-band')).toHaveText(label);
      const record = await stored<{ v: number; profile: Record<string, unknown> }>(page, PROFILE_KEY);
      expect(record?.v).toBe(3);
      expect(Object.keys(record?.profile ?? {}).sort()).toEqual(['ageBand', 'createdAt', 'id', 'nickname']);
      expect(record?.profile.ageBand).toBe(band);
    });
  }
});

test.describe('dashboard home', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileV3('adult'), [PARENT_KEY]: await parentJson() });
  });

  test('today goal, review, streak, continue and the word packs; links to the course map; no green; axe clean', async ({ page }) => {
    await page.goto('/home');
    const home = page.getByTestId('teen-home');
    await expect(home).toBeVisible();
    await waitForEntrance(page);
    await expect(page.getByTestId('teen-level')).toContainText('1');
    await expect(page.getByTestId('teen-goal')).toHaveText('0 / 3');
    await expect(page.getByTestId('teen-review')).toHaveText('0');
    await expect(page.getByTestId('teen-streak')).toHaveText('0일');
    await expect(page.getByTestId('teen-course-note')).toHaveCount(0);
    await expect(page.getByTestId('course-entry')).toBeVisible();
    await expect(page.getByTestId('today-button')).toContainText('이어서 하기');
    expect(await page.getByTestId('pack-card').count()).toBeGreaterThan(0);
    // no green anywhere on the screen (hue 75..165 with real saturation)
    const greens = await home.evaluate((root) => {
      const found: string[] = [];
      for (const el of [root, ...root.querySelectorAll('*')]) {
        const s = getComputedStyle(el);
        for (const c of [s.backgroundColor, s.color, s.borderTopColor]) {
          const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c);
          if (!m) continue;
          const [r, g, b] = [Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          if (max - min < 0.15) continue;
          const d = max - min;
          const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
          if (h * 60 > 75 && h * 60 < 165) found.push(c);
        }
      }
      return found;
    });
    expect(greens).toEqual([]);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('continue opens the first unit of the band course', async ({ page }) => {
    await page.goto('/home');
    await waitForEntrance(page);
    await page.getByTestId('today-button').click({ force: true });
    await expect(page).toHaveURL(/\/course\/adult-daily\/ad-u1-/);
  });
});

test.describe('elementary profiles', () => {
  test('keep the elementary home and never show the dashboard or the teen theme', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(4), [PARENT_KEY]: await parentJson() });
    await page.goto('/home');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('teen-home')).toHaveCount(0);
    await expect(html(page)).not.toHaveClass(/theme-teen/);
    expect(await savedBand(page)).toBe('elem-4');
  });
});

test.describe('changing the band is for the unlocked parent screen only', () => {
  const openLocked = async (page: Page, profile: string) => {
    await seed(page, { [PROFILE_KEY]: profile, [PARENT_KEY]: await parentJson() });
    await page.goto('/parent');
    await expect(page.getByTestId('parent-gate')).toBeVisible();
    await waitForSettled(page.getByTestId('parent-gate'));
  };

  test('without the password there is no band picker and nothing changes', async ({ page }) => {
    await openLocked(page, profileJson(4));
    await expect(page.getByTestId('band-settings')).toHaveCount(0);
    await expect(page.getByTestId('band-picker')).toHaveCount(0);
    expect(await savedBand(page)).toBe('elem-4');
    // a wrong password does not open it either
    await tapDigits(page, '0000');
    await page.getByTestId('gate-submit').click();
    await expect(page.getByTestId('band-settings')).toHaveCount(0);
    expect(await savedBand(page)).toBe('elem-4');
  });

  test('unlocked: elementary -> 성인 needs the password again and a yes, only ageBand changes, the home becomes the dashboard; back to 초등 works', async ({ page }) => {
    await openLocked(page, profileJson(4));
    await tapDigits(page, PIN);
    await page.getByTestId('gate-submit').click();
    await expect(page.getByTestId('parent-screen')).toBeVisible();
    await waitForSettled(page.getByTestId('parent-summary'));
    const picker = page.getByTestId('band-picker');
    await expect(picker.getByRole('button', { name: '초등' })).toHaveAttribute('aria-pressed', 'true');
    await picker.getByRole('button', { name: '성인' }).click();
    await expect(page.getByTestId('pin-confirm')).toBeVisible();
    await waitForSettled(page.getByTestId('pin-confirm'));
    expect(await savedBand(page)).toBe('elem-4'); // nothing before the password
    await tapDigits(page, PIN);
    await page.getByTestId('confirm-submit').click();
    await expect(page.getByText('성인 나이대로 바꿀까요?')).toBeVisible();
    expect(await savedBand(page)).toBe('elem-4'); // nothing before the yes
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(page.getByTestId('parent-toast')).toHaveText('바꿨어요');
    const record = await stored<{ v: number; profile: Record<string, unknown> }>(page, PROFILE_KEY);
    expect(record?.v).toBe(3);
    expect(Object.keys(record?.profile ?? {}).sort()).toEqual(['ageBand', 'createdAt', 'id', 'nickname']);
    expect(record?.profile.ageBand).toBe('adult');
    await expect(page.getByTestId('child-info')).toHaveText('콩이 · 성인');
    await expect(page.getByTestId('band-settings').getByRole('radio')).toHaveCount(0); // grade buttons go with elementary
    await page.getByTestId('parent-exit').click();
    await expect(page.getByTestId('teen-home')).toBeVisible();

    // the adult now opens "내 설정" with no parent check, and cannot change the band from there
    await page.getByTestId('parent-entry').click();
    await expect(page.getByTestId('parent-screen')).toBeVisible();
    await expect(page.getByTestId('parent-gate')).toHaveCount(0);
    await expect(page.getByTestId('band-picker')).toHaveCount(0);
    expect(await savedBand(page)).toBe('adult');
  });
});

test.describe('going back to elementary (middle keeps the parent check)', () => {
  test('middle -> 초등 with the password: the elementary home returns', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileV3('middle'), [PARENT_KEY]: await parentJson() });
    await page.goto('/parent');
    await waitForSettled(page.getByTestId('parent-gate'));
    await tapDigits(page, PIN);
    await page.getByTestId('gate-submit').click();
    await waitForSettled(page.getByTestId('parent-summary'));
    await page.getByTestId('band-picker').getByRole('button', { name: '초등' }).click();
    await tapDigits(page, PIN);
    await page.getByTestId('confirm-submit').click();
    await page.getByRole('button', { name: '바꾸기', exact: true }).click();
    await expect(page.getByTestId('parent-toast')).toHaveText('바꿨어요');
    expect(await savedBand(page)).toBe('elem-6');
    await page.getByTestId('parent-exit').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(html(page)).not.toHaveClass(/theme-teen/);
  });
});

test.describe('setup start hint (wide screens)', () => {
  test('tablet and up say why start is off; phones keep it hidden', async ({ page }) => {
    await page.goto('/');
    await waitForEntrance(page);
    const hint = page.getByTestId('setup-start-hint');
    if ((page.viewportSize()?.width ?? 0) >= 600) {
      await expect(hint).toBeVisible();
      await expect(hint).toHaveText('별명을 적어 주세요');
      await page.getByLabel('별명').fill('하늘');
      await expect(hint).toHaveText('학년을 골라 주세요');
      await page.getByRole('radio', { name: '4학년' }).click();
      await expect(hint).toHaveText('');
    } else {
      await expect(hint).toBeHidden();
    }
  });

  test('an unselected age button has a thin line like the grade buttons', async ({ page }) => {
    await page.goto('/');
    await waitForEntrance(page);
    const picker = page.getByTestId('band-picker');
    // 1.5px is snapped to device pixels by the browser: 1 to 1.5px, never 0
    const width = await picker.getByRole('button', { name: '중학' }).evaluate((el) => parseFloat(getComputedStyle(el).borderTopWidth));
    expect(width).toBeGreaterThanOrEqual(1);
    expect(width).toBeLessThanOrEqual(1.5);
    await expect(picker.getByRole('button', { name: '초등' })).toHaveCSS('border-top-width', '2px');
  });
});


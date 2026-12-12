import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, closeBoxDialog, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoSeriousA11yViolations, settled } from './helpers';

/** Streak (T18b): home attendance slot by grade band, result chip, KST day rules. Clock is fixed with page.clock. NOON = Sunday 2026-11-22 12:00 KST. */

interface Att {
  lastDay: string | null;
  streak: number;
  best: number;
}
const progressJson = (a: Att) => JSON.stringify({ v: 1, stars: 0, attendance: a, words: {}, days: {} });
const KST = (iso: string) => new Date(`${iso}+09:00`);
type Band = '1-2' | '3-4' | '5-6';

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function seedAttendance(page: Page, band: Band, a: Att): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(a) });
}

/** One whole round from home: every answer right. Ends on the result screen. */
async function finishRound(page: Page, stickers: 'close' | 'keep' = 'close'): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  await playRound(page, Array.from({ length: count }, () => 'right' as const), 0, { stickers });
}

const chip = (page: Page) => page.getByTestId('streak-chip');
const panel = (page: Page) => page.getByTestId('streak-panel');
const attendance = async (page: Page) => (await stored<{ attendance: Att }>(page, progressKey))?.attendance;

async function cellStates(page: Page): Promise<string[]> {
  return page.getByTestId('streak-cell').evaluateAll((els) => els.map((e) => e.getAttribute('data-state') ?? ''));
}

test.describe('home: grade bands and states', () => {
  test('0일: one breathing today cell, no "0", no words for 1~2학년', async ({ page }) => {
    await seedAttendance(page, '1-2', { lastDay: null, streak: 0, best: 0 });
    await page.goto('/home');
    await expect(panel(page)).toHaveAttribute('data-streak', '0');
    await expect(page.getByTestId('streak-flame')).toHaveAttribute('data-state', 'zero');
    expect(await cellStates(page)).toEqual(['empty', 'empty', 'empty', 'empty', 'empty', 'empty', 'today']);
    await expect(page.locator('[data-testid="streak-cell"][aria-current="date"]')).toHaveCount(1);
    await expect(page.getByTestId('streak-number')).toHaveCount(0);
    expect(await page.locator('.streak-inner').evaluate((el) => el.textContent.trim())).toBe('');
    await expect(panel(page)).toHaveAttribute('aria-label', '오늘 시작해요');
  });

  test('0일 for 3~4: "새로 시작해요", never "0일"', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: null, streak: 0, best: 0 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-title')).toHaveText('새로 시작해요');
    await expect(page.getByTestId('streak-best')).toHaveCount(0);
    await expect(panel(page)).not.toContainText('0일');
    await expect(page.getByTestId('streak-status')).toHaveText('오늘 한 판 하면 시작돼요');
  });

  test('5~6 with no streak but a best: "오늘 시작해요 · 최고 5일"', async ({ page }) => {
    await seedAttendance(page, '5-6', { lastDay: '2026-11-19', streak: 5, best: 5 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-title')).toHaveText('오늘 시작해요 · 최고 5일');
    await expect(page.getByTestId('streak-done-mark')).toHaveCount(0);
  });

  test('1~2학년, 7일: number + flame + sparkle, this week all filled, 7 cells with one today', async ({ page }) => {
    await seedAttendance(page, '1-2', { lastDay: '2026-11-22', streak: 7, best: 7 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-number')).toHaveText('7');
    await expect(page.getByTestId('streak-flame')).toHaveAttribute('data-state', 'lit');
    await expect(page.getByTestId('streak-sparkle')).toHaveCount(1);
    expect(await cellStates(page)).toEqual(['done', 'done', 'done', 'done', 'done', 'done', 'today-done']);
    await expect(page.locator('[data-testid="streak-cell"][aria-current="date"]')).toHaveCount(1);
    await expect(page.getByTestId('streak-status')).toHaveCount(0);
    await expect(page.locator('.streak-day')).toHaveCount(0);
    await expect(panel(page)).toHaveAttribute('aria-label', '연속 7일, 오늘 완료');
  });

  test('3~4학년, 7일: "연속 7일", best, weekdays (Monday first), "오늘 완료!"', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-22', streak: 7, best: 9 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-title')).toHaveText('연속 7일');
    await expect(page.getByTestId('streak-best')).toHaveText('최고 9일');
    await expect(page.getByTestId('streak-status')).toHaveText('오늘 완료!');
    expect(await page.locator('.streak-day').allTextContents()).toEqual(['월', '화', '수', '목', '금', '토', '일']);
    await expect(page.locator('.streak-day--today')).toHaveText('일');
    await expect(page.getByTestId('streak-sparkle')).toHaveCount(1);
  });

  test('5~6학년, 7일: one plain line and bars; check mark when done today', async ({ page }) => {
    await seedAttendance(page, '5-6', { lastDay: '2026-11-22', streak: 7, best: 12 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-title')).toHaveText('연속 7일 · 최고 12일');
    await expect(page.getByTestId('streak-done-mark')).toHaveCount(1);
    await expect(page.getByTestId('streak-status')).toHaveCount(0);
    await expect(page.getByTestId('streak-cells')).toHaveClass(/streak-cells--bar/);
    expect(await page.getByTestId('streak-cell').first().evaluate((el) => el.getBoundingClientRect().height)).toBeCloseTo(8, 0);
    expect(await page.locator('.streak-day').count()).toBe(7);
  });

  test('through yesterday, today still open: the number stays, today waits (ring), no warning words', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 3, best: 3 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-title')).toHaveText('연속 3일');
    await expect(page.getByTestId('streak-flame')).toHaveAttribute('data-state', 'open');
    expect(await cellStates(page)).toEqual(['empty', 'empty', 'empty', 'done', 'done', 'done', 'today']);
    await expect(page.getByTestId('streak-status')).toHaveText('오늘 한 판 하면 이어져요');
    await expect(panel(page)).toHaveAttribute('aria-label', '연속 3일, 오늘 한 판 하면 이어져요');
  });

  test('a missed day shows 0 and the best only: no "끊", "잃", warning words', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-19', streak: 5, best: 5 });
    await page.goto('/home');
    await expect(panel(page)).toHaveAttribute('data-streak', '0');
    await expect(page.getByTestId('streak-best')).toHaveText('최고 5일');
    const text = (await panel(page).textContent()) ?? '';
    for (const word of ['끊', '잃', '경고', '실패']) expect(text).not.toContain(word);
    expect(await cellStates(page)).toEqual(['empty', 'empty', 'empty', 'empty', 'empty', 'empty', 'today']);
  });

  for (const band of ['1-2', '3-4', '5-6'] as const) {
    test(`${band}: "오늘의 한 판" button is fully on the first screen, with the tallest state; no a11y violations`, async ({ page }) => {
      const api = trackApi(page);
      await seedAttendance(page, band, { lastDay: '2026-11-22', streak: 7, best: 12 });
      await page.goto('/home');
      await waitForEntrance(page);
      await waitForSettled(panel(page));
      await expect(page.getByTestId('today-button')).toBeInViewport({ ratio: 1 });
      const viewport = page.viewportSize();
      const box = await page.getByTestId('today-button').boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(viewport?.height ?? 0);
      // the slot stays inside the card and the page does not scroll sideways
      const card = await page.locator('.home-card').boundingBox();
      const slot = await panel(page).boundingBox();
      expect((slot?.x ?? 0) + (slot?.width ?? 0)).toBeLessThanOrEqual((card?.x ?? 0) + (card?.width ?? 0));
      expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
      await expectNoSeriousA11yViolations(page);
      expect(api).toEqual([]);
    });
  }

  for (const [band, flame, cell] of [
    ['1-2', 40, 32],
    ['3-4', 28, 28],
    ['5-6', 24, 8],
  ] as const) {
    test(`${band}: grade tokens reach the slot (flame ${String(flame)}px, ${band === '5-6' ? 'bar height' : 'cell'} ${String(cell)}px)`, async ({ page }) => {
      await seedAttendance(page, band, { lastDay: '2026-11-22', streak: 2, best: 2 });
      await page.goto('/home');
      const sizes = await page.evaluate(() => ({
        // layout size (offset*), not the animated box: the flame sways and breathes
        flame: document.querySelector<HTMLElement>('.streak-flame .icon')?.offsetWidth,
        cell: document.querySelector<HTMLElement>('.streak-cell')?.[
          document.querySelector('.streak-cells--bar') ? 'offsetHeight' : 'offsetWidth'
        ],
      }));
      expect(sizes.flame).toBe(flame);
      expect(sizes.cell).toBeCloseTo(cell, 0);
    });
  }
});

test.describe('round → result chip → home', () => {
  test('first round: chip "1", home shows 연속 1일 with today checked, saved once; reload keeps it', async ({ page }) => {
    const api = trackApi(page);
    await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
    await page.goto('/home');
    await expect(panel(page)).toHaveAttribute('data-streak', '0');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-kind', 'first');
    await expect(chip(page)).toHaveAttribute('data-streak', '1');
    await expect(chip(page)).toHaveAttribute('aria-label', '연속 1일째');
    await expect(chip(page)).toHaveAttribute('data-phase', 'done');
    await expect(page.getByTestId('streak-chip-text')).toHaveText('1');
    await expect(page.getByTestId('streak-chip-tag')).toHaveCount(0);
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 1, best: 1 });

    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(panel(page)).toHaveAttribute('data-streak', '1');
    await expect(panel(page)).toHaveAttribute('data-attended', 'true');
    await expect(page.getByTestId('streak-number')).toHaveText('1');
    expect((await cellStates(page)).at(-1)).toBe('today-done');
    await page.reload();
    await expect(panel(page)).toHaveAttribute('data-streak', '1');
    expect(api).toEqual([]);
  });

  test('a second round the same day: no chip, streak stays', async ({ page }) => {
    test.slow(); // two rounds back to back (8 questions each): over the 30s default on a slow runner
    await seedAttendance(page, '1-2', { lastDay: '2026-11-21', streak: 1, best: 1 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-streak', '2');
    await closeBoxDialog(page); // the first round of the day also brings a box (T112)
    await page.getByRole('button', { name: '한 번 더' }).click();
    await startRound(page);
    const count = await page.locator('[data-dot]').count();
    await playRound(page, Array.from({ length: count }, () => 'right' as const));
    await expect(chip(page)).toHaveCount(0);
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 2, best: 2 });
  });

  test('yesterday + today = 2: chip counts from 1 to 2 and the home shows 연속 2일', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 1, best: 1 });
    await page.goto('/home');
    await expect(page.getByTestId('streak-title')).toHaveText('연속 1일');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-kind', 'continue');
    await expect(chip(page)).toHaveAttribute('data-phase', 'done');
    await expect(page.getByTestId('streak-chip-text')).toHaveText('연속 2일째!');
    await expect(page.getByTestId('streak-chip-tag')).toHaveCount(0); // 2 days: no best-record tag
    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('streak-title')).toHaveText('연속 2일');
    await expect(page.getByTestId('streak-best')).toHaveText('최고 2일');
  });

  test('3 days and above the old best: "최고 기록" tag in the chip (3~4학년)', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-new-best', 'true');
    await expect(page.getByTestId('streak-chip-tag')).toHaveText('최고 기록');
    await expect(chip(page)).toHaveAttribute('aria-label', '연속 3일째, 새 최고 기록');
    await expect(page.getByTestId('streak-chip-tag')).toHaveCount(1);
  });

  test('3 days but below the old best: no tag', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 6 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-streak', '3');
    await expect(chip(page)).toHaveAttribute('data-new-best', 'false');
    await expect(page.getByTestId('streak-chip-tag')).toHaveCount(0);
  });

  test('1~2학년 new best: trophy icon instead of words', async ({ page }) => {
    await seedAttendance(page, '1-2', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await finishRound(page);
    await expect(page.getByTestId('streak-chip-tag')).toBeVisible();
    await expect(page.getByTestId('streak-chip-tag')).toHaveText('');
    await expect(page.getByTestId('streak-chip-text')).toHaveText('3');
    expect(await chip(page).evaluate((el) => el.textContent.trim())).toBe('3');
  });

  test('5~6학년: plain "연속 3일", no exclamation', async ({ page }) => {
    await seedAttendance(page, '5-6', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await finishRound(page);
    await expect(page.getByTestId('streak-chip-text')).toHaveText('연속 3일');
    await expect(chip(page)).not.toContainText('!');
  });

  test('skipping a day: streak restarts at 1, best stays; chip is a calm restart, no warning words', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-20', streak: 5, best: 5 });
    await page.goto('/home');
    await expect(panel(page)).toHaveAttribute('data-streak', '0');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-kind', 'restart');
    await expect(page.getByTestId('streak-chip-text')).toHaveText('다시 시작! 연속 1일');
    await expect(page.getByTestId('streak-chip-tag')).toHaveCount(0);
    for (const word of ['끊', '잃', '경고']) await expect(chip(page)).not.toContainText(word);
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 1, best: 5 });

  });

  test('a round after coming home from a round: the second round counts nothing more, home stays at 2', async ({ page }) => {
    test.slow(); // two rounds back to back
    await seedAttendance(page, '1-2', { lastDay: '2026-11-21', streak: 1, best: 1 });
    await page.goto('/home');
    await finishRound(page);
    await page.getByRole('button', { name: '홈으로' }).click();
    await finishRound(page);
    await expect(chip(page)).toHaveCount(0);
    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('streak-number')).toHaveText('2');
  });

  test('restart then one more day = 2 days, and the best record 5 is still shown', async ({ page }) => {
    await setFixedTime(page, KST('2026-11-23T10:00:00'));
    await seedAttendance(page, '3-4', { lastDay: '2026-11-22', streak: 1, best: 5 });
    await page.goto('/home');
    await finishRound(page);
    await expect(page.getByTestId('streak-chip-text')).toHaveText('연속 2일째!');
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-23', streak: 2, best: 5 });
    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('streak-title')).toHaveText('연속 2일');
    await expect(page.getByTestId('streak-best')).toHaveText('최고 5일');
  });

  test('a quit round does not count', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/home');
    await tapToday(page);
    await startRound(page);
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(panel(page)).toHaveAttribute('data-streak', '0');
    await expect(panel(page)).toHaveAttribute('data-attended', 'false');
    expect(await attendance(page)).toBeUndefined();
  });

  test('device date moved back: streak and best are not lowered, no chip', async ({ page }) => {
    await seedAttendance(page, '1-2', { lastDay: '2026-11-25', streak: 4, best: 6 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveCount(0);
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-25', streak: 4, best: 6 });
  });
});

test.describe('KST day boundary', () => {
  test('00:00:00 KST is a new day: yesterday 23:59 + today 00:00 = 2 days', async ({ page }) => {
    await setFixedTime(page, KST('2026-11-22T00:00:00'));
    await seedAttendance(page, '1-2', { lastDay: '2026-11-21', streak: 1, best: 1 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-streak', '2');
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 2, best: 2 });
  });

  test('23:59:59 KST is still the same KST day as an earlier round: no chip, streak stays 1', async ({ page }) => {
    await setFixedTime(page, KST('2026-11-22T23:59:59'));
    await seedAttendance(page, '1-2', { lastDay: '2026-11-22', streak: 1, best: 1 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveCount(0);
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 1, best: 1 });
  });

  test('a first round at 23:59 KST counts as that day (1 day)', async ({ page }) => {
    await setFixedTime(page, KST('2026-11-22T23:59:00'));
    await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-streak', '1');
    expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 1, best: 1 });
  });

  test.describe('device in Los Angeles', () => {
    test.use({ timezoneId: 'America/Los_Angeles' });

    test('the device time zone does not matter: KST day rules give the same result', async ({ page }) => {
      // 2026-11-22 03:00Z = 12:00 KST Sunday = 19:00 Saturday in Los Angeles
      await seedAttendance(page, '1-2', { lastDay: '2026-11-21', streak: 1, best: 1 });
      await page.goto('/home');
      await finishRound(page);
      await expect(chip(page)).toHaveAttribute('data-streak', '2');
      expect(await attendance(page)).toEqual({ lastDay: '2026-11-22', streak: 2, best: 2 });
    });
  });
});

test.describe('result chip motion and sound', () => {
  /** Counts the "streak" sound by its first note (880 Hz is set by no other effect sound). */
  async function countStreakSound(page: Page): Promise<void> {
    await page.addInitScript(() => {
      const w = window as unknown as { __streakSounds: number };
      w.__streakSounds = 0;
      const proto = AudioParam.prototype;
      // eslint-disable-next-line @typescript-eslint/unbound-method -- re-bound below with the real `this`
      const original = proto.setValueAtTime;
      proto.setValueAtTime = function setValueAtTime(this: AudioParam, value: number, time: number): AudioParam {
        if (value === 880) w.__streakSounds += 1;
        return original.call(this, value, time);
      };
    });
  }
  const sounds = (page: Page) => page.evaluate(() => (window as unknown as { __streakSounds: number }).__streakSounds);

  test('the whole chip sequence ends within 1600ms of the result opening; the streak sound plays once', async ({ page }) => {
    await countStreakSound(page);
    await page.addInitScript(() => {
      const w = window as unknown as { __chipTimes: { shown?: number; done?: number } };
      w.__chipTimes = {};
      new MutationObserver(() => {
        const result = document.querySelector('[data-testid="result-screen"]');
        const chipEl = document.querySelector('[data-testid="streak-chip"]');
        if (result && chipEl && w.__chipTimes.shown === undefined) w.__chipTimes.shown = performance.now();
        if (chipEl?.getAttribute('data-phase') === 'done' && w.__chipTimes.done === undefined) w.__chipTimes.done = performance.now();
      }).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
    });
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-phase', 'done');
    const t = await page.evaluate(() => (window as unknown as { __chipTimes: { shown: number; done: number } }).__chipTimes);
    expect(t.done - t.shown).toBeLessThanOrEqual(1600);
    expect(t.done - t.shown).toBeGreaterThan(1000);
    await expect.poll(() => sounds(page)).toBe(1);
  });

  test('a tap on the result skips to the final state at once', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await finishRound(page, 'keep');
    await expect(chip(page)).toHaveAttribute('data-streak', '3');
    await page.getByTestId('result-screen').click({ position: { x: 8, y: 8 } });
    await expect(chip(page)).toHaveAttribute('data-phase', 'done', { timeout: 300 });
    await expect(page.getByTestId('streak-chip-text')).toHaveText('연속 3일째!');
    await expect(page.getByTestId('streak-chip-tag')).toBeVisible();
  });

  test('muted: no streak sound', async ({ page }) => {
    await countStreakSound(page);
    await seed(page, {
      [PROFILE_KEY]: profileJson('1-2'),
      [progressKey]: progressJson({ lastDay: '2026-11-21', streak: 1, best: 1 }),
      'hanpan:muted': '1',
    });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-phase', 'done');
    expect(await sounds(page)).toBe(0);
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });

    test('chip and number are in their final state at once; flame and ring do not animate', async ({ page }) => {
      await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 2 });
      await page.goto('/home');
      const names = await page.evaluate(() =>
        [...document.querySelectorAll('.streak-flame, .streak-cell')].map((el) => getComputedStyle(el).animationName),
      );
      expect(new Set(names)).toEqual(new Set(['none']));
      await finishRound(page);
      await expect(chip(page)).toHaveAttribute('data-phase', 'done');
      await expect(page.getByTestId('streak-chip-text')).toHaveText('연속 3일째!');
      await expect(page.getByTestId('streak-chip-tag')).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });
  });

  test('result at 3~4: chip sits between the star pill and the words, centered; no a11y violations', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await finishRound(page);
    await expect(chip(page)).toHaveAttribute('data-phase', 'done');
    await waitForSettled(page.getByTestId('result-screen'));
    const pill = await page.getByTestId('navy-pill').boundingBox();
    const box = await chip(page).boundingBox();
    const words = await page.getByTestId('known-words').boundingBox();
    const viewport = page.viewportSize();
    expect(box?.y ?? 0).toBeGreaterThan((pill?.y ?? 0) + (pill?.height ?? 0));
    expect((box?.y ?? 0) + (box?.height ?? 0)).toBeLessThanOrEqual(words?.y ?? 0);
    expect((box?.x ?? 0) + (box?.width ?? 0) / 2).toBeCloseTo((viewport?.width ?? 0) / 2, -1);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('welcome back bubble (streak-screens.md 2-4)', () => {
  const bubble = (page: Page) => page.getByTestId('welcome-bubble');
  const BROKEN: Att = { lastDay: '2026-11-19', streak: 3, best: 5 };

  test('not shown for a first-time user (best 0)', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: null, streak: 0, best: 0 });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(bubble(page)).toHaveCount(0);
  });

  test('not shown while the streak is running (yesterday kept) or after today counted', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-21', streak: 2, best: 2 });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(bubble(page)).toHaveCount(0);
    await finishRound(page);
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(bubble(page)).toHaveCount(0);
  });

  test('not shown when today is already attended', async ({ page }) => {
    await seedAttendance(page, '3-4', { lastDay: '2026-11-22', streak: 1, best: 4 });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(bubble(page)).toHaveCount(0);
  });

  for (const [band, text] of [
    ['1-2', '다시 만나서 반가워!'],
    ['3-4', '다시 만나서 반가워!'],
    ['5-6', '어서 와요, 반가워요!'],
  ] as const) {
    test(`${band}: says "${text}" without pushing the today button off the first screen`, async ({ page }) => {
      await seedAttendance(page, band, BROKEN);
      await page.goto('/home');
      await waitForEntrance(page);
      await expect(bubble(page)).toHaveText(text);
      await expect(bubble(page)).not.toContainText(/잃|끊|못/);
      const viewport = page.viewportSize();
      const cta = await page.getByTestId('today-button').boundingBox();
      expect((cta?.y ?? 0) + (cta?.height ?? 0)).toBeLessThanOrEqual(viewport?.height ?? 0);
      const box = await bubble(page).boundingBox();
      const mute = await page.getByTestId('mute-button').boundingBox();
      expect((box?.y ?? 0) + (box?.height ?? 0) - 8).toBeGreaterThan(mute?.y ?? 0); // sanity: boxes are real
      expect((box?.y ?? 0) >= (mute?.y ?? 0) + (mute?.height ?? 0) || (box?.x ?? 0) + (box?.width ?? 0) <= (mute?.x ?? 0)).toBe(true);
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(viewport?.width ?? 0);
    });
  }

  test('does not move the layout, closes with one tap', async ({ page }) => {
    await seedAttendance(page, '3-4', BROKEN);
    // Keep the bubble (2400ms) open while this test measures and runs axe; its own dismissal has its own test below.
    await page.addInitScript(() => {
      const realSetTimeout = window.setTimeout.bind(window);
      window.setTimeout = ((handler: TimerHandler, ms?: number, ...args: unknown[]) =>
        realSetTimeout(handler, ms === 2400 ? 60_000 : ms, ...args)) as typeof window.setTimeout;
    });
    await page.goto('/home');
    await waitForEntrance(page);
    await settled(page.getByTestId('today-button')); // its spring entrance changes the size by a pixel while it runs
    // The button itself breathes (scale 1 <-> 1.02), so its box moves by sub-pixels all the time; layout shift is measured on
    // its wrapper, which only the page layout moves, and compared exactly (no rounding).
    const wrapBox = () =>
      page.locator('.home-cta-wrap').evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { y: r.y, height: r.height };
      });
    const before = await wrapBox();
    await expect(bubble(page)).toBeVisible();
    expect(await wrapBox()).toEqual(before);
    await expectNoSeriousA11yViolations(page);
    await bubble(page).click();
    await expect(bubble(page)).toHaveCount(0);
  });

  test('goes away by itself after a moment', async ({ page }) => {
    await seedAttendance(page, '3-4', BROKEN);
    await page.goto('/home');
    await expect(bubble(page)).toBeVisible();
    await expect(bubble(page)).toHaveCount(0, { timeout: 6000 });
  });

  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('still shows, and closes on a tap', async ({ page }) => {
      await seedAttendance(page, '5-6', BROKEN);
      await page.goto('/home');
      await expect(bubble(page)).toHaveText('어서 와요, 반가워요!');
      await bubble(page).click();
      await expect(bubble(page)).toHaveCount(0);
    });
  });
});

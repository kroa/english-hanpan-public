import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { expect, test, waitForEntrance } from './fixtures';
import { finishPinSetup, profileJsonV1, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations } from './helpers';

/** Production build: first-run setup → home (T3·T4, team-lead decision: one profile, no picker). */

const PROFILE_KEY = 'hanpan:v1:profile';
const SAVED = { v: 2, profile: { id: 'e2e-1', nickname: '콩이', grade: 6, createdAt: '2026-11-22T00:00:00.000Z' } };

/** Every request to /api is recorded; the whole flow must make none (A8). */
function trackApi(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/api')) calls.push(req.url());
  });
  return calls;
}

/** Seeds device storage before the app runs (only once, so reloads keep what the app wrote). */
async function seed(page: Page, entries: Record<string, string>) {
  await page.addInitScript((data) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, entries);
}

const nickname = (page: Page) => page.getByLabel('별명');
const startButton = (page: Page) => page.getByRole('button', { name: '시작하기!' });
/** The start button is aria-disabled (not disabled) on purpose: tapping it explains what is missing. */
const tapBlockedStart = (page: Page) => startButton(page).click({ force: true });
const problems = (page: Page) => page.getByTestId('setup-problems');

async function openSetup(page: Page) {
  await page.goto('/');
  await expect(page.getByTestId('setup-screen')).toBeVisible();
  await waitForEntrance(page);
}

async function completeSetup(page: Page, name: string, grade: string) {
  await nickname(page).fill(name);
  await page.getByRole('radio', { name: grade }).click();
  await startButton(page).click();
  await finishPinSetup(page);
  await expect(page).toHaveURL(/\/home$/);
  await expect(page.getByTestId('home-screen')).toBeVisible();
}

test.describe('first-run setup', () => {
  test('A1: with no saved data, / shows the mascot greeting and setup, no login', async ({ page }) => {
    const api = trackApi(page);
    await openSetup(page);
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByText('안녕! 나는 몽글이야. 네 별명을 알려 줘!')).toBeVisible();
    await expect(page.locator('.setup .mascot')).toBeVisible();
    for (const word of ['로그인', '가입', '비밀번호', '이메일']) {
      await expect(page.getByText(word)).toHaveCount(0);
    }
    await expect(page.getByTestId('mute-button')).toBeVisible();
    expect(api).toEqual([]);
  });

  test('A2: the only inputs are the nickname and the six grades', async ({ page }) => {
    await openSetup(page);
    await expect(page.locator('input, select, textarea')).toHaveCount(1);
    await expect(page.locator('input')).toHaveAttribute('type', 'text');
    await expect(page.getByRole('radiogroup', { name: '몇 학년이야?' })).toBeVisible();
    await expect(page.getByRole('radio')).toHaveText(['1학년', '2학년', '3학년', '4학년', '5학년', '6학년']);
    await expect(page.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);
    await expect(page.getByText('진짜 이름 말고 별명으로 해요')).toBeVisible();
  });

  test('A3: 0 characters is blocked with a plain reason', async ({ page }) => {
    await openSetup(page);
    await expect(startButton(page)).toHaveAttribute('aria-disabled', 'true');
    await page.getByRole('radio', { name: '4학년' }).click();
    await tapBlockedStart(page);
    await expect(problems(page)).toHaveText('별명을 적어 줘!');
    await nickname(page).fill('   ');
    await tapBlockedStart(page);
    await expect(problems(page)).toHaveText('별명을 적어 줘!');
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate((k) => localStorage.getItem(k), PROFILE_KEY)).toBeNull();
  });

  test('A3: a grade must be picked', async ({ page }) => {
    await openSetup(page);
    await nickname(page).fill('콩');
    await tapBlockedStart(page);
    await expect(problems(page)).toHaveText('몇 학년인지 골라 줘!');
    await expect(page).toHaveURL(/\/$/);
  });

  test('A3: 9 characters is blocked, 8 characters is allowed', async ({ page }) => {
    await openSetup(page);
    await page.getByRole('radio', { name: '2학년' }).click();
    await nickname(page).fill('가나다라마바사아자');
    await expect(problems(page)).toHaveText('별명은 8글자까지야');
    await expect(startButton(page)).toHaveAttribute('aria-disabled', 'true');
    await tapBlockedStart(page);
    await expect(page).toHaveURL(/\/$/);

    await nickname(page).fill('가나다라마바사아');
    await expect(problems(page)).toHaveText('');
    await expect(startButton(page)).toHaveAttribute('aria-disabled', 'false');
    await startButton(page).click();
    await finishPinSetup(page);
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('가나다라마바사아');
  });

  test('A3 + A4: a 1-character nickname is saved and a reload goes straight home', async ({ page }) => {
    const api = trackApi(page);
    await openSetup(page);
    await completeSetup(page, ' 콩 ', '4학년');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('콩');
    const stored = await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, PROFILE_KEY);
    expect(stored).toMatchObject({ v: 3, profile: { nickname: '콩', ageBand: 'elem-4' } });
    expect(Object.keys((stored as { profile: object }).profile).sort()).toEqual(['ageBand', 'createdAt', 'id', 'nickname']);

    await page.reload();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await page.goto('/');
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId('setup-screen')).toHaveCount(0);
    expect(api).toEqual([]);
  });

  test('picking a grade switches data-grade and the mascot size at once; inside one group nothing changes', async ({ page }) => {
    await openSetup(page);
    const html = page.locator('html');
    await expect(html).toHaveAttribute('data-grade', '3-4');
    const mascotWidth = () => page.locator('.setup .mascot').evaluate((el) => el.getBoundingClientRect().width);
    expect(await mascotWidth()).toBeCloseTo(80, 0);
    await page.getByRole('radio', { name: '1학년' }).click();
    await expect(html).toHaveAttribute('data-grade', '1-2');
    await expect(page.getByRole('radio', { name: '1학년' })).toHaveAttribute('aria-checked', 'true');
    await expect.poll(mascotWidth).toBeCloseTo(96, 0);
    await page.getByRole('radio', { name: '1학년' }).press('ArrowRight');
    await expect(page.getByRole('radio', { name: '2학년' })).toHaveAttribute('aria-checked', 'true');
    await expect(html).toHaveAttribute('data-grade', '1-2');
    expect(await mascotWidth()).toBeCloseTo(96, 0);
    await page.getByRole('radio', { name: '2학년' }).press('ArrowRight');
    await expect(html).toHaveAttribute('data-grade', '3-4');
    await expect.poll(mascotWidth).toBeCloseTo(80, 0);
    await page.getByRole('radio', { name: '3학년' }).press('ArrowRight');
    await page.getByRole('radio', { name: '4학년' }).press('ArrowRight');
    await expect(html).toHaveAttribute('data-grade', '5-6');
    await expect(page.getByRole('radio', { name: '5학년' })).toBeFocused();
    await expect.poll(mascotWidth).toBeCloseTo(64, 0);
    await page.getByRole('radio', { name: '5학년' }).press('ArrowRight');
    await expect(page.getByRole('radio', { name: '6학년' })).toBeFocused();
    await expect(html).toHaveAttribute('data-grade', '5-6');
  });

  test('H1: six grade buttons, 64px tall, at least 56px wide, 12px apart, none overlapping', async ({ page }) => {
    await openSetup(page);
    const radios = page.getByRole('radio');
    await expect(radios).toHaveCount(6);
    const boxes = await radios.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as { x: number; y: number; width: number; height: number }));
    for (const b of boxes) {
      expect(b.height).toBeGreaterThanOrEqual(63.5);
      expect(b.width).toBeGreaterThanOrEqual(56);
    }
    const cols = new Set(boxes.map((b) => Math.round(b.x)));
    const rows = new Set(boxes.map((b) => Math.round(b.y)));
    expect([cols.size, rows.size]).toEqual([2, 3]);
    for (let i = 0; i < boxes.length; i += 1) {
      for (let j = i + 1; j < boxes.length; j += 1) {
        const p = boxes[i];
        const q = boxes[j];
        if (!p || !q) throw new Error('no box');
        const apart = p.x + p.width <= q.x + 0.5 || q.x + q.width <= p.x + 0.5 || p.y + p.height <= q.y + 0.5 || q.y + q.height <= p.y + 0.5;
        expect(apart, `${String(i + 1)}학년 and ${String(j + 1)}학년 overlap`).toBe(true);
      }
    }
    const first = boxes[0];
    const second = boxes[1];
    const third = boxes[2];
    if (!first || !second || !third) throw new Error('no box');
    expect(second.x - (first.x + first.width)).toBeCloseTo(12, 0);
    expect(third.y - (first.y + first.height)).toBeCloseTo(12, 0);
    await expectNoHorizontalScroll(page);
  });

  test('H2: no grade is chosen at first and start stays off; 1학년 and 6학년 each start', async ({ page }) => {
    await openSetup(page);
    await expect(page.locator('[role="radio"][aria-checked="true"]')).toHaveCount(0);
    await nickname(page).fill('콩');
    await expect(startButton(page)).toHaveAttribute('aria-disabled', 'true');
    await tapBlockedStart(page);
    await expect(problems(page)).toHaveText('몇 학년인지 골라 줘!');
    await expect(page).toHaveURL(/\/$/);
    await page.getByRole('radio', { name: '1학년' }).click();
    await expect(startButton(page)).toHaveAttribute('aria-disabled', 'false');
    await startButton(page).click();
    await finishPinSetup(page);
    await expect(page).toHaveURL(/\/home$/);
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, PROFILE_KEY)).toMatchObject({ v: 3, profile: { ageBand: 'elem-1' } });
    await expect(page.getByTestId('grade-chip')).toHaveAccessibleName('1학년, 학년 바꾸기');
  });

  test('H2: 6학년 starts and is saved as 6', async ({ page }) => {
    await openSetup(page);
    await completeSetup(page, '별', '6학년');
    expect(await page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, PROFILE_KEY)).toMatchObject({ v: 3, profile: { ageBand: 'elem-6' } });
    await expect(page.locator('html')).toHaveAttribute('data-grade', '5-6');
    await expect(page.getByTestId('grade-chip')).toHaveAccessibleName('6학년, 학년 바꾸기');
  });

  test('Enter in the nickname field starts once everything is filled', async ({ page }) => {
    await openSetup(page);
    await page.getByRole('radio', { name: '6학년' }).click();
    await nickname(page).fill('별');
    await nickname(page).press('Enter');
    await finishPinSetup(page);
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.locator('html')).toHaveAttribute('data-grade', '5-6');
  });

  test('fits one screen: start button visible without scrolling, nothing overflows', async ({ page }) => {
    await openSetup(page);
    await page.getByRole('radio', { name: '4학년' }).click();
    await tapBlockedStart(page);
    await nickname(page).fill('가나다라마바사아자');
    const box = await startButton(page).boundingBox();
    const viewport = page.viewportSize();
    if (!box || !viewport) throw new Error('no layout');
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(box.height).toBeGreaterThanOrEqual(56);
    await expectNoHorizontalScroll(page);
    for (const radio of await page.getByRole('radio').all()) {
      const r = await radio.boundingBox();
      expect(r?.height ?? 0).toBeGreaterThanOrEqual(56);
      expect(r?.width ?? 0).toBeGreaterThanOrEqual(56);
      expect(await radio.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    }
    const mute = await page.getByTestId('mute-button').boundingBox();
    const bubble = await page.locator('.setup-bubble').boundingBox();
    if (!mute || !bubble) throw new Error('no layout');
    expect(bubble.y >= mute.y + mute.height || bubble.x + bubble.width <= mute.x).toBe(true);
  });

  test('axe: no critical or serious violations on setup (empty, with reasons) and home', async ({ page }) => {
    await openSetup(page);
    await expectNoSeriousA11yViolations(page);
    await tapBlockedStart(page);
    await nickname(page).fill('가나다라마바사아자');
    await expectNoSeriousA11yViolations(page);
    await nickname(page).fill('콩');
    await page.getByRole('radio', { name: '2학년' }).click();
    await startButton(page).click();
    await waitForSettled(page.getByTestId('pin-setup'));
    await expectNoSeriousA11yViolations(page); // the parent password step too
    await finishPinSetup(page);
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await waitForEntrance(page);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('profile saved by the older app (storage v1)', () => {
  const PROGRESS_KEY = 'hanpan:v1:progress:e2e-1';
  const progress = JSON.stringify({ v: 1, stars: 42, attendance: { lastDay: '2026-11-21', streak: 4, best: 6 }, words: {}, days: {}, stickers: { 'first-star': '2026-11-20' } });

  for (const [band, grade, theme] of [['1-2', 2, '1-2'], ['3-4', 4, '3-4'], ['5-6', 6, '5-6']] as const) {
    test(`band ${band} opens straight home as grade ${String(grade)}, keeps the data and rewrites as v3 (v1 -> v2 -> v3)`, async ({ page }) => {
      const v1 = profileJsonV1(band);
      await seed(page, { [PROFILE_KEY]: v1, [PROGRESS_KEY]: progress });
      await page.goto('/');
      await expect(page).toHaveURL(/\/home$/);
      await expect(page.getByRole('heading', { level: 1 })).toHaveText('콩이');
      await expect(page.locator('html')).toHaveAttribute('data-grade', theme);
      const saved = await page.evaluate(
        ([k, b, p]) => ({ profile: localStorage.getItem(k), backup: localStorage.getItem(b), progress: localStorage.getItem(p) }),
        [PROFILE_KEY, `hanpan:backup:migrated:${PROFILE_KEY}`, PROGRESS_KEY] as const,
      );
      expect(JSON.parse(saved.profile ?? 'null')).toMatchObject({ v: 3, profile: { ageBand: `elem-${String(grade)}`, confirmGrade: true } });
      expect(saved.backup).toBe(v1);
      // The home visit also grants the decor items 42 stars qualify for (retroactive grant, ADR 0014); the rest of the record is kept as it was.
      const { items, unseenItems, ...rest } = JSON.parse(saved.progress ?? 'null') as Record<string, unknown>;
      expect(rest).toEqual(JSON.parse(progress));
      expect(Object.keys(items as object).sort()).toEqual(['bg-sky', 'face-round', 'furn-bed', 'head-ribbon']);
      expect((unseenItems as string[]).sort()).toEqual(['bg-sky', 'face-round', 'furn-bed', 'head-ribbon']);
    });
  }
});

test.describe('saved profile and routing', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: JSON.stringify(SAVED) });
  });

  test('opening the app goes straight home, themed for the saved grade', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('콩이');
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 3판 남았어요');
    await expect(page.locator('html')).toHaveAttribute('data-grade', '5-6');
    await expect(page.getByTestId('mute-button')).toBeVisible();
    await expectNoHorizontalScroll(page);
  });

  test('the play route opens the game start and the back button leads home', async ({ page }) => {
    await page.goto('/play/listen/g6-nature');
    await expect(page.getByTestId('play-screen')).toHaveAttribute('data-pack', 'g6-nature');
    await expect(page.getByTestId('start-round')).toBeVisible();
    await expect(page.getByTestId('mute-button')).toBeVisible();
    await waitForEntrance(page);
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/play\/listen\/g6-nature$/);
  });

  test('unknown or malformed paths are replaced', async ({ page }) => {
    for (const path of ['/some/deep/link', '/play/match/g1-animals', '/play/listen/nope', '/home/']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/home$/);
    }
  });
});

test.describe('without a profile', () => {
  test('home and play send the child to setup', async ({ page }) => {
    for (const path of ['/home', '/play/listen/g1-animals', '/some/deep/link']) {
      await page.goto(path);
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByTestId('setup-screen')).toBeVisible();
    }
  });

  test('corrupt saved data is backed up and setup starts fresh', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: '{not json' });
    await page.goto('/');
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('hanpan:backup:hanpan:v1:profile'))).toBe('{not json');
    await completeSetup(page, '콩', '4학년');
  });

  test('when the device refuses to store, the app keeps working from memory', async ({ page }) => {
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException('full', 'QuotaExceededError');
      };
    });
    await openSetup(page);
    await completeSetup(page, '콩', '2학년');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('콩');
  });
});

test.describe('production build (A9)', () => {
  test('/ shows no showcase, and /dev/showcase goes back to /', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('setup-screen')).toBeVisible();
    await expect(page.getByText('디자인 시스템 쇼케이스')).toHaveCount(0);
    await expect(page.locator('section.panel')).toHaveCount(0);
    await page.goto('/dev/showcase');
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByTestId('setup-screen')).toBeVisible();
  });

  // The E2E servers build their own production output (dist-e2e: limits on, dist-open: limits off; T107), so
  // check those rather than dist/, which a CI E2E shard never builds.
  for (const out of ['dist-e2e', 'dist-open']) {
    test(`${out}/ (production build) contains no showcase code`, () => {
      const dist = fileURLToPath(new URL(`../../${out}/`, import.meta.url));
      const files = readdirSync(dist, { recursive: true })
        .map(String)
        .filter((f) => /\.(js|css|html)$/.test(f));
      expect(files.some((f) => f.endsWith('.js'))).toBe(true);
      for (const file of files) {
        const text = readFileSync(join(dist, file), 'utf8');
        for (const marker of ['showcase-header', '디자인 시스템 쇼케이스', 'grade-switcher', '보상 팝업 열기']) {
          expect(text.includes(marker), `${file} contains ${marker}`).toBe(false);
        }
      }
    });
  }
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('setup works without shake, jump or confetti', async ({ page }) => {
    await openSetup(page);
    await tapBlockedStart(page);
    await expect(problems(page)).not.toHaveText('');
    expect(await page.locator('.setup-card').evaluate((el) => getComputedStyle(el).transform)).toMatch(
      /^(none|matrix\(1, 0, 0, 1, 0, 0\))$/,
    );
    await nickname(page).fill('콩');
    await page.getByRole('radio', { name: '4학년' }).click();
    await startButton(page).click();
    await finishPinSetup(page);
    await expect(page.getByText('콩, 반가워!')).toBeVisible();
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    await expect(page).toHaveURL(/\/home$/);
  });
});

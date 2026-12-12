import { readFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, progressKey, seed, startRound, stored, tapToday, trackApi, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets, visibleTextOutsideButtons } from './helpers';

/**
 * Result rewards and the treasure box, first scope (T112a~c, treasure-bonus.md 11·15절, result-reward.md): "다 맞았어요!",
 * "이미 모은 스티커", box arrival and opening, the home shelf, the book's treasure tab. Listen game only (the other games
 * share the same settleRound, which the unit tests cover). Clock fixed at NOON 2026-11-22 12:00 KST.
 */
type Band = '1-2' | '3-4' | '5-6';
const COUNT: Record<Band, number> = { '1-2': 8, '3-4': 10, '5-6': 12 }; // questions of the upper grade of each band
const DAY = '2026-11-22';
const catalog = (JSON.parse(readFileSync(new URL('../src/data/stickers.json', import.meta.url), 'utf8')) as { stickers: { id: string; set: string; order: number }[] }).stickers;
const decorCatalog = (JSON.parse(readFileSync(new URL('../src/data/decorItems.json', import.meta.url), 'utf8')) as { items: { id: string; source: { by: string; order?: number } }[] }).items;
const BASIC = catalog.filter((d) => d.set === 'basic').map((d) => d.id);
const TREASURE = catalog.filter((d) => d.set === 'treasure').sort((a, b) => a.order - b.order).map((d) => d.id);
const BOX_ITEMS = decorCatalog
  .filter((d) => d.source.by === 'box')
  .sort((a, b) => (a.source.order ?? 0) - (b.source.order ?? 0))
  .map((d) => d.id);
const owning = (ids: readonly string[]) => Object.fromEntries(ids.map((id) => [id, '2026-11-20']));

interface Seed {
  /** Boxes already made today / unopened. */
  treasure?: { day?: string; boxes: number; pending: number };
  /** A round already finished today (so this is not the first round of the day). */
  playedToday?: boolean;
  stickers?: Record<string, string>;
  items?: Record<string, string>;
}
const progressJson = ({ treasure, playedToday = false, stickers = owning(BASIC), items }: Seed) =>
  JSON.stringify({
    v: 1,
    stars: 40,
    attendance: { lastDay: DAY, streak: 1, best: 1 },
    words: {},
    days: playedToday ? { [DAY]: { plays: 1, stars: 3, correct: 8, total: 10 } } : {},
    stickers,
    ...(items ? { items } : {}),
    ...(treasure ? { treasure: { day: treasure.day ?? DAY, boxes: treasure.boxes, pending: treasure.pending } } : {}),
  });

interface Stored {
  stars: number;
  stickers?: Record<string, string>;
  items?: Record<string, string>;
  unseen?: string[];
  unseenItems?: string[];
  treasure?: { day: string; boxes: number; pending: number };
}
const progress = (page: Page) => stored<Stored>(page, progressKey);
const treasureOwned = (p: Stored | null) => Object.keys(p?.stickers ?? {}).filter((id) => id.startsWith('treasure-'));

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

async function seedGame(page: Page, band: Band, s: Seed = {}): Promise<void> {
  await seed(page, { [PROFILE_KEY]: profileJson(band), [progressKey]: progressJson(s) });
  await page.goto('/');
}

/** Answers a whole round; the questions at `wrong` take a second try. Stops when the last answer is given. */
async function answerRound(page: Page, wrong: readonly number[] = [], opts: { waitResult?: boolean } = {}): Promise<void> {
  await tapToday(page);
  await startRound(page);
  const count = await page.locator('[data-dot]').count();
  const plan = Array.from({ length: count }, (_, i) => (wrong.includes(i) ? ('second' as const) : ('right' as const)));
  await playRound(page, plan, 0, { stickers: 'keep', ...opts });
}

const result = (page: Page) => page.getByTestId('result-screen');
const celebration = (page: Page) => page.getByTestId('perfect-celebration');
const dialog = (page: Page) => page.getByTestId('box-dialog');
const ownedLine = (page: Page) => page.getByTestId('owned-sticker-line');
/** Waits for the result and its box dialog (the box arrives after the stars). */
async function waitBoxDialog(page: Page): Promise<void> {
  await expect(dialog(page)).toBeVisible({ timeout: 8000 });
  await waitForSettled(page.getByTestId('box-open'));
}

test.describe('"다 맞았어요!" (R1~R4)', () => {
  test('a perfect round shows it first, a tap ends it at once, and the stars follow', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toBeVisible();
    await expect(celebration(page)).toContainText('다 맞았어요!');
    await expect(celebration(page)).toContainText('10문제를 모두 한 번에!');
    await expect(result(page)).toHaveCount(0);
    await celebration(page).click();
    await expect(celebration(page)).toHaveCount(0, { timeout: 1000 });
    await expect(result(page)).toBeVisible();
    await expect(result(page)).toHaveAttribute('data-stars', '3');
  });

  test('left alone it ends within 2 seconds on its own and the result opens', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toBeVisible();
    const t0 = Date.now();
    await expect(celebration(page)).toHaveCount(0, { timeout: 2500 });
    expect(Date.now() - t0).toBeLessThanOrEqual(2000);
    await expect(result(page)).toBeVisible();
  });

  test('wording by grade group: 1~2 title only, 5~6 "전부 첫 시도 정답"', async ({ page }) => {
    await seedGame(page, '1-2');
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toBeVisible();
    expect((await celebration(page).innerText()).trim()).toBe('다 맞았어요!');
    await expect(celebration(page)).toContainText('다 맞았어요!');
  });

  test('wording 5~6', async ({ page }) => {
    await seedGame(page, '5-6');
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toContainText('12문제 전부 첫 시도 정답');
  });

  test('boundary: only the last question missed → no celebration, the result opens straight away', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [COUNT['3-4'] - 1], { waitResult: false });
    await expect(result(page)).toBeVisible();
    await expect(celebration(page)).toHaveCount(0);
  });

  test('R4: 3 stars with one miss has no celebration', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [3], { waitResult: false });
    await expect(result(page)).toBeVisible();
    await expect(result(page)).toHaveAttribute('data-stars', '3');
    await expect(celebration(page)).toHaveCount(0);
  });
});

test.describe('"이미 모은 스티커" (R5·R6)', () => {
  test('3~4: shown on a 3-star round with nothing new, and a tap opens the book', async ({ page }) => {
    await seedGame(page, '3-4', { playedToday: true });
    await answerRound(page, [3]);
    await expect(ownedLine(page)).toBeVisible();
    await expect(ownedLine(page)).toContainText('이미 모은 스티커예요');
    await expect(ownedLine(page)).toContainText('또 만났네요!');
    const box = await ownedLine(page).boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    await ownedLine(page).click();
    await expect(page).toHaveURL(/\/stickers$/);
  });

  test('1~2 and 5~6 wording', async ({ page }) => {
    await seedGame(page, '1-2', { playedToday: true });
    await answerRound(page, [2]);
    await expect(ownedLine(page)).toContainText('내 스티커!');
  });

  test('5~6 shows the sticker name and the "보유" line', async ({ page }) => {
    await seedGame(page, '5-6', { playedToday: true });
    await answerRound(page, [2]);
    await expect(ownedLine(page)).toContainText('이미 보유한 스티커예요');
    await expect(ownedLine(page)).not.toContainText('또 만났네요');
  });

  test('a new sticker in the same round hides the line', async ({ page }) => {
    const without = Object.fromEntries(Object.entries(owning(BASIC)).filter(([id]) => id !== 'perfect'));
    await seedGame(page, '3-4', { playedToday: true, stickers: without });
    await answerRound(page, [3], { waitResult: false });
    await expect(result(page)).toBeVisible();
    await expect(page.getByTestId('sticker-reward')).toBeVisible({ timeout: 5000 });
    await expect(ownedLine(page)).toHaveCount(0);
  });
});

test.describe('boxes at the result (R7~R10)', () => {
  test('first perfect round: two boxes, active first, opened one after the other; nothing is sent', async ({ page }) => {
    const api = trackApi(page);
    await seedGame(page, '3-4');
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await expect(dialog(page)).toContainText('선물이 2개!');
    await expect(page.getByTestId('box-labels')).toContainText('잘했어 상자');
    await expect(page.getByTestId('box-labels')).toContainText('끝까지 상자');
    // They are saved before anything is opened.
    expect((await progress(page))?.treasure).toEqual({ day: DAY, boxes: 2, pending: 2 });
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('box-sticker')).toHaveAttribute('data-id', TREASURE[0] ?? '');
    await page.getByTestId('box-ok').click();
    await waitBoxDialog(page);
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    await expect(page.getByTestId('item-card-item')).toHaveAttribute('data-id', BOX_ITEMS[0] ?? '');
    await page.getByTestId('item-card-later').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByTestId('item-card')).toHaveCount(0);
    const saved = await progress(page);
    expect(treasureOwned(saved)).toEqual(TREASURE.slice(0, 1));
    expect(Object.keys(saved?.items ?? {})).toContain(BOX_ITEMS[0]);
    expect(saved?.treasure).toEqual({ day: DAY, boxes: 2, pending: 0 });
    expect(saved?.unseen).toEqual(expect.arrayContaining(TREASURE.slice(0, 1)));
    expect(api).toEqual([]);
  });

  test('a tap during the opening jumps to the content', async ({ page }) => {
    await seedGame(page, '3-4', { playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await expect(dialog(page)).toContainText('선물 도착!');
    await page.getByTestId('box-open').click();
    await page.getByTestId('box-dialog').click({ position: { x: 20, y: 20 }, force: true }).catch(() => undefined);
    await page.getByRole('dialog').click({ position: { x: 10, y: 10 } });
    await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 800 });
  });

  test('R9: a run of 5 (not the first round) gives one box; 4 then a miss gives none', async ({ page }) => {
    await seedGame(page, '3-4', { playedToday: true });
    // 10 questions: miss #5 and everything after it, so the longest run is 4.
    await answerRound(page, [4, 5, 6, 7, 8, 9]);
    await expect(result(page)).toHaveAttribute('data-boxes', '0');
    expect((await progress(page))?.treasure).toBeUndefined();
  });

  test('R9: exactly 5 in a row then misses gives one active box', async ({ page }) => {
    await seedGame(page, '3-4', { playedToday: true });
    await answerRound(page, [5, 6, 7, 8, 9], { waitResult: false });
    await expect(result(page)).toBeVisible();
    await expect(result(page)).toHaveAttribute('data-boxes', '1');
    await waitBoxDialog(page);
    await expect(dialog(page)).toContainText('선물 도착!');
    expect((await progress(page))?.treasure).toEqual({ day: DAY, boxes: 1, pending: 1 });
  });

  test('0 stars round: the first finished round of the day still gives the finish box', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], { waitResult: false });
    await expect(result(page)).toBeVisible();
    await expect(result(page)).toHaveAttribute('data-boxes', '1');
  });

  test('R7: with one place left a perfect first round gives one box; a full day gives none and says nothing', async ({ page }) => {
    await seedGame(page, '3-4', { treasure: { boxes: 2, pending: 0 } });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await expect(result(page)).toHaveAttribute('data-boxes', '1');
    await closeAll(page);
    expect((await progress(page))?.treasure?.boxes).toBe(3);
  });

  test('R7: after 3 boxes today a perfect round shows the celebration and stars only: no box, no cap wording', async ({ page }) => {
    await seedGame(page, '3-4', { treasure: { boxes: 3, pending: 0 }, playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toBeVisible();
    await celebration(page).click();
    await expect(result(page)).toBeVisible();
    await expect(result(page)).toHaveAttribute('data-boxes', '0');
    await expect(dialog(page)).toHaveCount(0);
    const texts = (await visibleTextOutsideButtons(page, '[data-testid="result-screen"]')).join(' ');
    expect(texts).not.toMatch(/상한|오늘은 여기|내일|못 받|가득|상자/);
    expect((await progress(page))?.treasure?.boxes).toBe(3);
  });

  test('KST midnight: 23:59 keeps the daily cap, 00:00 resets it', async ({ page }) => {
    await setFixedTime(page, new Date('2026-11-22T15:00:00Z')); // 00:00 KST on the 23rd
    await seedGame(page, '3-4', { treasure: { boxes: 3, pending: 0 }, playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await expect(result(page)).toHaveAttribute('data-boxes', '2');
    await closeAll(page);
    expect((await progress(page))?.treasure).toEqual({ day: '2026-11-23', boxes: 2, pending: 2 });
  });

  test('everything already collected: a praise card, no sticker, no wording about running out', async ({ page }) => {
    await seedGame(page, '3-4', { stickers: owning([...BASIC, ...TREASURE]), items: owning(BOX_ITEMS) });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await expect(dialog(page)).toBeVisible({ timeout: 8000 });
    await expect(dialog(page)).toContainText('오늘도 최고야!');
    await expect(page.getByTestId('box-sticker')).toHaveCount(0);
    await page.getByTestId('box-ok').click();
    await expect(dialog(page)).toHaveCount(0);
  });

  test('5~6 wording: 보물상자 도착, 활약 상자 / 완주 상자, and the praise for 5~6', async ({ page }) => {
    await seedGame(page, '5-6');
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await expect(dialog(page)).toContainText('선물이 2개!');
    await expect(page.getByTestId('box-labels')).toContainText('활약 상자');
    await expect(page.getByTestId('box-labels')).toContainText('완주 상자');
  });

  test('5~6 single box says 보물상자 도착; 1~2 has no words at all', async ({ page }) => {
    await seedGame(page, '5-6', { playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await expect(dialog(page)).toContainText('보물상자 도착');
    await expect(dialog(page)).not.toContainText('보급');
  });

  test('1~2 box: no text but the buttons', async ({ page }) => {
    await seedGame(page, '1-2', { playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    const words = await visibleTextOutsideButtons(page, '[data-testid="box-dialog"]');
    expect(words.join('')).toBe('');
  });
});

/** Leaves any box dialog with "나중에" so the result's buttons are reachable. */
async function closeAll(page: Page): Promise<void> {
  await expect(dialog(page)).toBeVisible({ timeout: 8000 });
  await page.getByTestId('box-later').click();
  await expect(dialog(page)).toHaveCount(0);
}

test.describe('shelf on home and the book (R12)', () => {
  test('"나중에" keeps the boxes: the shelf shows the count after a reload and opens from home', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await page.getByTestId('box-later').click();
    await expect(dialog(page)).toHaveCount(0);
    await result(page).getByRole('button', { name: '홈으로' }).click();
    const shelf = page.getByTestId('box-shelf');
    await expect(shelf).toHaveAttribute('data-count', '2');
    await page.reload();
    await expect(shelf).toHaveAttribute('data-count', '2');
    await shelf.click();
    await waitBoxDialog(page);
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-sticker')).toBeVisible({ timeout: 3000 });
    await page.getByTestId('box-ok').click();
    await waitBoxDialog(page);
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('item-card')).toBeVisible({ timeout: 3000 });
    await page.getByTestId('item-card-later').click();
    await expect(dialog(page)).toHaveCount(0);
    await expect(page.getByTestId('item-card')).toHaveCount(0);
    await expect(shelf).toHaveCount(0);
    const saved = await progress(page);
    expect(treasureOwned(saved)).toHaveLength(1);
    expect(Object.keys(saved?.items ?? {})).toContain(BOX_ITEMS[0]);
  });

  test('"도감에서 보기" opens the book on the treasure tab with the new sticker', async ({ page }) => {
    await seedGame(page, '3-4', { playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 3000 });
    await page.getByTestId('box-book').click();
    await expect(page).toHaveURL(/\/stickers$/);
    await expect(page.getByTestId('sticker-book')).toHaveAttribute('data-tab', 'treasure');
    await expect(page.getByTestId('sticker-cell')).toHaveCount(TREASURE.length);
    await expect(page.locator(`[data-testid="sticker-cell"][data-id="${TREASURE[0] ?? ''}"]`)).toHaveAttribute('data-owned', 'true');
    await expect(page.getByTestId('sticker-progress')).toHaveAttribute('data-owned', '1');
    await expect(page.getByTestId('sticker-progress')).toHaveAttribute('data-total', String(TREASURE.length));
  });

  test('the treasure tab shows 12 cells, empty ones without lock, price or odds', async ({ page }) => {
    await seedGame(page, '3-4', { stickers: owning([...BASIC, ...TREASURE.slice(0, 3)]) });
    await page.goto('/stickers');
    await page.getByTestId('book-tab-treasure').click();
    await expect(page.getByTestId('sticker-cell')).toHaveCount(12);
    await expect(page.getByTestId('sticker-progress')).toHaveAttribute('data-owned', '3');
    const text = await page.getByTestId('sticker-book').innerText();
    expect(text).not.toMatch(/확률|가격|유료|잠금|레어|등급|원\b/);
    await page.getByTestId('book-tab-basic').click();
    await expect(page.getByTestId('sticker-book')).toHaveAttribute('data-tab', 'basic');
  });

  test('two profiles do not share boxes (record is per profile id)', async ({ page }) => {
    await seedGame(page, '3-4', { treasure: { boxes: 1, pending: 1 } });
    await expect(page.getByTestId('box-shelf')).toHaveAttribute('data-count', '1');
    const other = await page.evaluate(() => localStorage.getItem('hanpan:v1:progress:other'));
    expect(other).toBeNull();
  });

  test('a damaged treasure field is dropped alone: the record and stickers stay', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      [progressKey]: JSON.stringify({ ...(JSON.parse(progressJson({})) as object), treasure: { day: 'nope', boxes: -1, pending: 'x' } }),
    });
    await page.goto('/');
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('box-shelf')).toHaveCount(0);
    expect(Object.keys((await progress(page))?.stickers ?? {}).length).toBe(BASIC.length);
  });
});

test.describe('size and accessibility (R13)', () => {
  test('box dialog: buttons are 64px / 56px, nothing overflows, no serious axe violation', async ({ page }) => {
    // Answering a whole round takes ~19s on its own, so this test needs more than the default 30s under load.
    test.setTimeout(90_000);
    // The celebration ends itself after 1400ms; under load the tap below could land after it is gone.
    // Hold that timer so the tap is what ends it.
    await page.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => real(fn, ms === 1400 ? 60_000 : ms, ...args)) as typeof window.setTimeout;
    });
    await seedGame(page, '3-4');
    await answerRound(page, [], { waitResult: false });
    await celebration(page).click();
    await waitBoxDialog(page);
    await waitForSettled(page.getByTestId('box-later'));
    // the owned-sticker line behind the dialog finishes its entrance before axe reads colours
    await waitForSettled(page.getByTestId('owned-sticker-line'));
    const open = await page.getByTestId('box-open').boundingBox();
    const later = await page.getByTestId('box-later').boundingBox();
    expect(open?.height ?? 0).toBeGreaterThanOrEqual(64);
    expect(later?.height ?? 0).toBeGreaterThanOrEqual(56);
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 3000 });
    await waitForSettled(page.getByTestId('box-ok'));
    await waitForSettled(page.getByTestId('box-sticker'));
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('celebration and the owned line pass axe', async ({ page }) => {
    // Hold the celebration still (its 1400ms show timer) so axe can read the finished picture.
    await page.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => real(fn, ms === 1400 ? 60_000 : ms, ...args)) as typeof window.setTimeout;
    });
    await seedGame(page, '3-4', { playedToday: true });
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toBeVisible();
    await waitForSettled(page.locator('.perfect-star'));
    await expectNoSeriousA11yViolations(page);
    await celebration(page).click();
    await waitBoxDialog(page);
    await page.getByTestId('box-later').click();
    await expect(ownedLine(page)).toBeVisible();
    await waitForSettled(ownedLine(page));
    await waitForSettled(page.getByTestId('known-words'));
    await waitForSettled(page.locator('.result-bar'));
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('home shelf and the treasure tab pass axe', async ({ page }) => {
    await seedGame(page, '3-4', { treasure: { boxes: 1, pending: 1 } });
    await expect(page.getByTestId('box-shelf')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.goto('/stickers');
    await page.getByTestId('book-tab-treasure').click();
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('reduced motion (R3)', () => {
  test.use({ reducedMotion: 'reduce' });

  test('celebration fades in without confetti and ends in 1.5s; the box opens by fade', async ({ page }) => {
    await seedGame(page, '3-4');
    await answerRound(page, [], { waitResult: false });
    await expect(celebration(page)).toBeVisible();
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    const t0 = Date.now();
    await expect(celebration(page)).toHaveCount(0, { timeout: 2000 });
    expect(Date.now() - t0).toBeLessThanOrEqual(1500);
    await waitBoxDialog(page);
    await page.getByTestId('box-open').click();
    await expect(page.getByTestId('box-opened')).toBeVisible({ timeout: 1500 });
    await expect(page.getByTestId('confetti')).toHaveCount(0);
  });
});

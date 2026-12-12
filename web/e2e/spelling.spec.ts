import type { Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import {
  NOON,
  PROFILE_KEY,
  closeStickerReward,
  fakeSpeech,
  profileJson,
  progressKey,
  seed,
  spoken,
  stored,
  tapToday,
  trackApi,
  waitForSettled,
  type FakeSpeechMode,
} from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/**
 * 철자 퍼즐 (T14, spelling-game.md 8절 S1~S15) and the home game chips (ADR 0013 8절). Clock fixed at NOON.
 * Bands use the upper grade (2 / 4 / 6); a number 1~6 picks one grade. Production build, 390×844 and 820×1180.
 */
type Band = '1-2' | '3-4' | '5-6';
const QUESTIONS: Record<Band, number> = { '1-2': 6, '3-4': 8, '5-6': 10 };
const GRADE_QUESTIONS: Record<number, number> = { 1: 5, 2: 6, 3: 8, 4: 8, 5: 10, 6: 10 };
const GRADE_HINTS: Record<number, number | 'unlimited'> = { 1: 'unlimited', 2: 'unlimited', 3: 3, 4: 3, 5: 2, 6: 1 };
const GRADE_EXTRA: Record<number, number> = { 1: 0, 2: 0, 3: 1, 4: 2, 5: 2, 6: 3 };

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
});

interface Stored {
  stars: number;
  game?: string;
  days: Record<string, { plays: number }>;
  treasure?: { boxes: number; pending: number };
}
const progress = (page: Page) => stored<Stored>(page, progressKey);

async function setup(page: Page, grade: Band | 1 | 2 | 3 | 4 | 5 | 6, mode: FakeSpeechMode = 'ok', extra: Record<string, string> = {}): Promise<void> {
  await fakeSpeech(page, mode);
  await seed(page, { [PROFILE_KEY]: profileJson(grade), ...extra });
}

/** Opens a spelling round straight from the URL (the free pack of the grade is found by the app) and presses 시작. */
async function openRound(page: Page): Promise<void> {
  await page.goto('/home');
  await page.getByTestId(`game-chip-spelling`).click();
  await tapToday(page);
  await expect(page).toHaveURL(/\/play\/spelling\//);
  await page.getByTestId('start-round').click();
  await expect(screen(page)).toHaveAttribute('data-phase', 'asking');
}

const screen = (page: Page) => page.getByTestId('spelling-screen');
const slots = (page: Page) => page.getByTestId('letter-slot');
const tiles = (page: Page) => page.getByTestId('letter-tile');

/** The word of the question on screen: the last word the speech was asked to say. */
async function currentWord(page: Page): Promise<string> {
  const said = await spoken(page);
  const last = said.at(-1);
  if (!last) throw new Error('nothing spoken yet');
  return last.text;
}

/** Letters still to place: the empty and "next" slots count, in order. */
async function remainingLetters(page: Page): Promise<string[]> {
  const word = await currentWord(page);
  const states = await slots(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
  return Array.from(word).filter((_, i) => states[i] !== 'prefilled' && states[i] !== 'filled');
}

async function tapLetter(page: Page, letter: string): Promise<void> {
  await page.locator(`[data-testid="letter-tile"][data-letter="${letter}"]:not([data-state="used"])`).first().click();
}

/** A tile whose letter is NOT the one the next blank needs (not yet tapped as wrong). */
async function wrongTileId(page: Page, skip: readonly string[] = []): Promise<string> {
  const need = (await remainingLetters(page))[0];
  const all = await tiles(page).evaluateAll((els) => els.map((e) => ({ id: e.getAttribute('data-id') ?? '', letter: e.getAttribute('data-letter') ?? '', state: e.getAttribute('data-state') ?? '' })));
  const hit = all.find((t) => t.letter !== need && t.state !== 'used' && !skip.includes(t.id));
  if (!hit) throw new Error('no wrong tile left');
  return hit.id;
}
const tileById = (page: Page, id: string) => page.locator(`[data-testid="letter-tile"][data-id="${id}"]`);

/** Solves the question on screen and waits for the next one (or the result after the last). */
async function solve(page: Page, index: number, total: number): Promise<void> {
  await expect(page.locator(`[data-dot="${String(index)}"]`)).toHaveAttribute('data-status', 'current');
  for (const letter of await remainingLetters(page)) await tapLetter(page, letter);
  if (index < total - 1) await expect(page.locator(`[data-dot="${String(index + 1)}"]`)).toHaveAttribute('data-status', 'current', { timeout: 6000 });
}

async function solveAll(page: Page, total: number): Promise<void> {
  for (let i = 0; i < total; i += 1) await solve(page, i, total);
  await expect(page.getByTestId('result-screen').or(page.getByTestId('perfect-celebration'))).toBeVisible({ timeout: 8000 });
}

test.describe('round shape by grade (S1·S2·S11)', () => {
  for (const [band, total] of Object.entries(QUESTIONS) as [Band, number][]) {
    test(`${band}: ${String(total)} dots, meaning ${band === '1-2' ? 'hidden' : 'shown'}, no wording about colour or X`, async ({ page }) => {
      await setup(page, band);
      await openRound(page);
      await expect(page.locator('[data-dot]')).toHaveCount(total);
      await expect(page.getByTestId('spelling-meaning')).toHaveCount(band === '1-2' ? 0 : 1);
      await expect(page.getByTestId('spelling-emoji')).toBeVisible();
      await expect(screen(page)).not.toContainText(/틀렸|오답|실패|X/);
    });
  }

  for (const grade of [1, 6] as const) {
    test(`grade ${String(grade)}: slots, tiles and hint dots follow the table`, async ({ page }) => {
      await setup(page, grade);
      await openRound(page);
      await expect(page.locator('[data-dot]')).toHaveCount(GRADE_QUESTIONS[grade] ?? 0);
      const word = await currentWord(page);
      const states = await slots(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
      expect(states).toHaveLength(word.length);
      const blanks = states.filter((s) => s !== 'prefilled').length;
      if (grade === 1) {
        expect(word).toHaveLength(3);
        expect(blanks).toBe(2);
        expect(states[0]).toBe('prefilled');
      } else {
        expect(word.length).toBeGreaterThanOrEqual(4); // widened only when the data is short
        expect(blanks).toBe(word.length); // everything is a blank
      }
      await expect(tiles(page)).toHaveCount(blanks + (GRADE_EXTRA[grade] ?? 0));
      const hints = GRADE_HINTS[grade];
      await expect(page.getByTestId('hint-button')).toHaveAttribute('data-left', String(hints));
    });
  }
});

test.describe('tiles (S4·S5·S9)', () => {
  test('a right tile goes to the leftmost blank; a wrong one sways, turns lavender and goes back; nothing red', async ({ page }) => {
    await setup(page, '3-4');
    await openRound(page);
    const word = await currentWord(page);
    const before = await slots(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
    const firstBlank = before.findIndex((s) => s === 'next');
    const bad = await wrongTileId(page);
    await tileById(page, bad).click();
    await expect(tileById(page, bad)).toHaveAttribute('data-state', 'wrong');
    await expect(page.getByTestId('spelling-mascot')).toHaveAttribute('data-expression', 'retry');
    await expect(tileById(page, bad)).toHaveAttribute('data-state', 'idle', { timeout: 2000 });
    expect(await slots(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-state')))).toEqual(before);
    const [first] = await remainingLetters(page);
    await tapLetter(page, first ?? '');
    const after = await slots(page).evaluateAll((els) => els.map((e) => [e.getAttribute('data-state'), e.textContent]));
    expect(after[firstBlank]).toEqual(['filled', word[firstBlank]]);
  });

  test('a whole word: the star flies to the dots, the word is spoken again, the next question opens by itself', async ({ page }) => {
    await setup(page, '3-4');
    await openRound(page);
    const word = await currentWord(page);
    for (const letter of await remainingLetters(page)) await tapLetter(page, letter);
    await expect(screen(page)).toHaveAttribute('data-phase', 'feedback');
    await expect(page.getByTestId('flying-star')).toBeVisible();
    await expect(page.locator('[data-dot="0"]')).toHaveAttribute('data-status', 'correct');
    expect((await spoken(page)).filter((s) => s.text === word).length).toBeGreaterThanOrEqual(2);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 4000 });
  });

  test('a tap on the screen after a right word skips the wait', async ({ page }) => {
    await setup(page, '3-4');
    await openRound(page);
    for (const letter of await remainingLetters(page)) await tapLetter(page, letter);
    await page.waitForTimeout(700);
    await screen(page).click({ position: { x: 5, y: 300 } });
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 1000 });
  });

  test('the same wrong tile tapped again counts once: three taps on it never reach the glow', async ({ page }) => {
    await setup(page, '5-6');
    await openRound(page);
    const bad = await wrongTileId(page);
    for (let i = 0; i < 4; i += 1) await tileById(page, bad).click({ force: true });
    await expect(screen(page)).toHaveAttribute('data-phase', 'asking');
    await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveCount(0);
  });
});

test.describe('wrong taps 3 and 4 (S6)', () => {
  test('3rd wrong tap lights the right tile; 4th shows the answer, the dot says "revealed" and the word is in "다시 볼 단어"', async ({ page }) => {
    test.slow();
    await setup(page, '5-6');
    await openRound(page);
    const word = await currentWord(page);
    const used: string[] = [];
    for (let i = 0; i < 3; i += 1) {
      const id = await wrongTileId(page, used);
      used.push(id);
      await tileById(page, id).click();
    }
    const [need] = await remainingLetters(page);
    await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveAttribute('data-letter', need ?? '');
    await expect(page.getByTestId('hint-button')).toHaveAttribute('data-left', '1'); // the glow cost no hint
    const id = await wrongTileId(page, used);
    await tileById(page, id).click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'feedback');
    await expect(page.locator('[data-dot="0"]')).toHaveAttribute('data-status', 'revealed');
    const text = await slots(page).evaluateAll((els) => els.map((e) => e.textContent).join(''));
    expect(text).toBe(word);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 5000 });
    for (let i = 1; i < 10; i += 1) await solve(page, i, 10);
    await expect(page.getByTestId('result-screen')).toBeVisible({ timeout: 8000 });
    await closeStickerReward(page);
    await expect(page.getByTestId('review-words')).toContainText(word);
    await expect(page.getByTestId('result-screen')).toHaveAttribute('data-stars', '3'); // 9 of 10 first try
  });
});

test.describe('hints (S7)', () => {
  test('grade 2: any number of hints, each lights the right tile', async ({ page }) => {
    await setup(page, 2);
    await openRound(page);
    for (let i = 0; i < 4; i += 1) {
      await page.getByTestId('hint-button').click();
      const [need] = await remainingLetters(page);
      await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveAttribute('data-letter', need ?? '');
    }
    await expect(page.getByTestId('hint-dots')).toHaveCount(0);
  });

  test('grade 6: one hint per question: the dot goes off, a second press does nothing, the next question has it again; first try is kept', async ({ page }) => {
    test.slow();
    await setup(page, 6);
    await openRound(page);
    await page.getByTestId('hint-button').click();
    await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveCount(1);
    await expect(page.getByTestId('hint-button')).toHaveAttribute('data-left', '0');
    await expect(page.getByTestId('hint-button')).toHaveAttribute('aria-disabled', 'true');
    await expect(page.locator('.spelling-hint-dot[data-on="true"]')).toHaveCount(0);
    await page.waitForTimeout(2300);
    await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveCount(0);
    // aria-disabled: a press is allowed but does nothing
    await page.getByTestId('hint-button').click({ force: true });
    await expect(page.locator('[data-testid="letter-tile"][data-state="glow"]')).toHaveCount(0);
    for (const letter of await remainingLetters(page)) await tapLetter(page, letter);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 6000 });
    await expect(page.getByTestId('hint-button')).toHaveAttribute('data-left', '1');
    for (let i = 1; i < 10; i += 1) await solve(page, i, 10);
    // hints never break "first try": a perfect round
    await expect(page.getByTestId('perfect-celebration')).toBeVisible({ timeout: 8000 });
  });
});

test.describe('a whole round settles like every game (R11, S12)', () => {
  test('result, stars, plays and boxes; the day cap continues from earlier games; nothing is sent over the network', async ({ page }) => {
    test.slow();
    const api = trackApi(page);
    const saved = JSON.stringify({ v: 1, stars: 40, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, stickers: {}, treasure: { day: '2026-11-22', boxes: 2, pending: 0 } });
    await setup(page, '3-4', 'ok', { [progressKey]: saved });
    await openRound(page);
    await solveAll(page, QUESTIONS['3-4']);
    await page.getByTestId('perfect-celebration').click();
    await expect(page.getByTestId('result-screen')).toBeVisible();
    await expect(page.getByTestId('result-screen')).toHaveAttribute('data-stars', '3');
    await expect(page.getByTestId('result-screen')).toHaveAttribute('data-boxes', '1'); // 2 already today + 1 = the cap of 3
    const p = await progress(page);
    expect(p?.days['2026-11-22']?.plays).toBe(1);
    expect(p?.treasure).toEqual({ day: '2026-11-22', boxes: 3, pending: 1 });
    expect(p?.game).toBe('spelling');
    expect(api).toEqual([]);
  });

  test('without speech (speechSynthesis removed) a round can still be finished', async ({ page }) => {
    test.slow();
    await fakeSpeech(page, 'missing');
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/home');
    await page.getByTestId('game-chip-spelling').click();
    await tapToday(page);
    await page.getByTestId('start-round').click();
    // no sound and no letters of the word on screen: try the tiles one by one (wrong taps are allowed, a 4th reveals)
    for (let i = 0; i < QUESTIONS['3-4']; i += 1) {
      await expect(page.locator(`[data-dot="${String(i)}"]`)).toHaveAttribute('data-status', 'current');
      for (let guard = 0; guard < 40 && (await screen(page).getAttribute('data-phase')) === 'asking'; guard += 1) {
        const ids = await tiles(page).evaluateAll((els) => els.filter((e) => e.getAttribute('data-state') !== 'used').map((e) => e.getAttribute('data-id') ?? ''));
        const filled = () => slots(page).evaluateAll((els) => els.filter((e) => e.getAttribute('data-state') === 'filled').length);
        const before = await filled();
        for (const id of ids) {
          await tileById(page, id).click({ force: true });
          if ((await filled()) !== before || (await screen(page).getAttribute('data-phase')) !== 'asking') break;
        }
      }
    }
    await expect(page.getByTestId('result-screen').or(page.getByTestId('perfect-celebration'))).toBeVisible({ timeout: 8000 });
  });

  test('S13: quitting in the middle adds no play and no stars', async ({ page }) => {
    await setup(page, '3-4');
    await openRound(page);
    await page.getByRole('button', { name: '나가기' }).click();
    await expect(page.getByText('그만할까요?')).toBeVisible();
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page).toHaveURL(/\/home$/);
    const p = await progress(page);
    expect(p === null || (p.stars === 0 && Object.keys(p.days).length === 0)).toBe(true);
  });
});

test.describe('home game chips (ADR 0013 8절)', () => {
  // ADR 0018 PR3c: the handwriting dictation chip is back (three chips).
  test('three chips in a radio group; spelling is saved, the button opens it, a reload keeps it; the packs open it too', async ({ page }) => {
    await setup(page, '3-4');
    await page.goto('/home');
    const chips = page.getByTestId('game-chips');
    await expect(chips).toHaveAttribute('data-count', '3');
    await expect(page.getByTestId('game-chip-dictation')).toHaveCount(1);
    await expect(page.getByTestId('game-chip-listen')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('game-chip-spelling')).toHaveAttribute('aria-checked', 'false');
    await page.getByTestId('game-chip-spelling').click();
    await expect(page.getByTestId('game-chip-spelling')).toHaveAttribute('aria-checked', 'true');
    expect((await progress(page))?.game).toBe('spelling');
    await page.reload();
    await expect(page.getByTestId('game-chip-spelling')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('game-chip-listen').click();
    await tapToday(page);
    await expect(page).toHaveURL(/\/play\/listen\//);
    await page.goBack();
    await page.getByTestId('game-chip-spelling').click();
    await tapToday(page);
    await expect(page).toHaveURL(/\/play\/spelling\//);
  });

  test('arrow keys move the choice; the chosen chip also has a check', async ({ page }) => {
    await setup(page, '5-6');
    await page.goto('/home');
    await page.getByTestId('game-chip-listen').focus();
    await page.keyboard.press('ArrowRight');
    await expect(page.getByTestId('game-chip-spelling')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('game-chip-spelling').locator('.game-chip-check')).toHaveCount(1);
    await expect(page.getByTestId('game-chip-listen').locator('.game-chip-check')).toHaveCount(0);
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('game-chip-listen')).toHaveAttribute('aria-checked', 'true');
  });

  test('a saved dictation choice is kept: its chip is checked and the button opens the handwriting dictation', async ({ page }) => {
    const saved = JSON.stringify({ v: 1, stars: 3, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {}, game: 'dictation' });
    await setup(page, '3-4', 'ok', { [progressKey]: saved });
    await page.goto('/home');
    await expect(page.getByTestId('game-chip-dictation')).toHaveAttribute('aria-checked', 'true');
    await tapToday(page);
    await expect(page).toHaveURL(/\/play\/dictation\//);
    await expect(page.getByTestId('dictation-screen')).toBeVisible();
  });

  test('a damaged game value is dropped alone: the record stays and the first game is used', async ({ page }) => {
    const saved = JSON.stringify({ v: 1, stars: 12, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {}, game: 'chess' });
    await setup(page, '3-4', 'ok', { [progressKey]: saved });
    await page.goto('/home');
    await expect(page.getByTestId('game-chip-listen')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('home-screen')).toContainText('12');
  });

  test('chips are 56px or more high, fit the width, and pass axe', async ({ page }) => {
    await setup(page, '1-2');
    await page.goto('/home');
    await waitForSettled(page.getByTestId('game-chips'));
    for (const id of ['listen', 'spelling', 'dictation']) {
      const box = await page.getByTestId(`game-chip-${id}`).boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    }
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('size and accessibility (S15)', () => {
  for (const band of ['1-2', '3-4', '5-6'] as const) {
    test(`${band}: every question fits the width and passes the touch rule; axe is clean`, async ({ page }) => {
      test.slow();
      await setup(page, band);
      await openRound(page);
      const total = QUESTIONS[band];
      for (let i = 0; i < total; i += 1) {
        await expect(page.locator(`[data-dot="${String(i)}"]`)).toHaveAttribute('data-status', 'current');
        await waitForSettled(page.getByTestId('letter-tiles').locator('button').last());
        await expectNoHorizontalScroll(page);
        const width = page.viewportSize()?.width ?? 0;
        // 7 letters or more use 56px high slots so a narrow slot is not a tall sliver (design review T113)
        const heights = await slots(page).evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().height)));
        expect(new Set(heights).size).toBe(1);
        expect(heights[0]).toBe(heights.length >= 7 ? 56 : 68);
        const sl = await slots(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right]));
        for (const [l, r] of sl) {
          expect(l).toBeGreaterThanOrEqual(0);
          expect(r).toBeLessThanOrEqual(width);
        }
        const tl = await tiles(page).evaluateAll((els) => els.map((e) => e.getBoundingClientRect()).map((r) => [r.left, r.right, r.width, r.height]));
        for (const [l, r, w, h] of tl) {
          expect(l).toBeGreaterThanOrEqual(0);
          expect(r).toBeLessThanOrEqual(width);
          expect(w ?? 0).toBeGreaterThanOrEqual(56);
          expect(h ?? 0).toBeGreaterThanOrEqual(64);
        }
        if (i === 0) {
          await expectTouchTargets(page);
          await expectNoSeriousA11yViolations(page);
        }
        await solve(page, i, total);
      }
    });
  }
});

test.describe('reduced motion and mute (S14)', () => {
  test.use({ reducedMotion: 'reduce' });
  test('tiles do not fly, no star flight or confetti; the round still goes on', async ({ page }) => {
    await setup(page, '3-4');
    await openRound(page);
    const bad = await wrongTileId(page);
    await tileById(page, bad).click();
    await expect(tileById(page, bad)).toHaveAttribute('data-state', 'wrong');
    for (const letter of await remainingLetters(page)) await tapLetter(page, letter);
    await expect(screen(page)).toHaveAttribute('data-phase', 'feedback');
    await expect(page.getByTestId('flying-star')).toHaveCount(0);
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 4000 });
  });
});

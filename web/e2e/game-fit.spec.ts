import type { Page } from '@playwright/test';
import { expect, setFixedTime, test } from './fixtures';
import {
  NOON,
  PROFILE_KEY,
  answerCard,
  fakeSpeech,
  listen,
  profileJson,
  seed,
  startRound,
  waitForSettled,
  wrongCard,
  type FakeSpeechMode,
} from './game';

/**
 * Real-device feedback (Lenovo Xiaoxin Pad, Chrome with address bar + Android nav bar): the visible height is
 * smaller than the sizes we assumed. The listen game must need no page scroll in every state, at every size
 * below, and the cards, speaker and progress dots must sit fully inside the first screen.
 * Runs in the tablet-landscape project (touch); each block sets its own size.
 */

const SIZES = [
  // landscape
  { width: 1333, height: 620 },
  { width: 1280, height: 600 },
  { width: 1333, height: 700 },
  { width: 1280, height: 720 },
  { width: 1280, height: 800 },
  // portrait tablet
  { width: 600, height: 880 },
  { width: 600, height: 940 },
  { width: 640, height: 900 },
  { width: 720, height: 1000 },
  { width: 800, height: 900 },
  { width: 800, height: 1000 },
  { width: 800, height: 1050 },
  { width: 800, height: 1100 },
  { width: 800, height: 1230 },
  { width: 820, height: 1180 },
  // phones
  { width: 390, height: 844 },
  { width: 360, height: 740 },
] as const;

/** 'no-english' = the tablet has no English voice: the game switches to reading mode (word slot + notice bubble). */
const SPEECH: readonly FakeSpeechMode[] = ['ok', 'no-english'];
/** One grade per card count (T85): 1학년 3 cards, 4학년 4 cards, 6학년 5 cards. */
const GRADE_CASES = [
  { grade: 1, pack: 'g1-animals', cards: 3 },
  { grade: 4, pack: 'g4-town', cards: 4 },
  { grade: 6, pack: 'g6-nature', cards: 5 },
] as const;

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
  height: number;
}

/** One atomic read of every box (cards leave the screen shortly after a correct answer). */
async function snapshot(page: Page): Promise<{ scroll: number; inner: number; boxes: Record<string, Box[]> }> {
  return page.evaluate(() => {
    const all = (sel: string): Box[] =>
      [...document.querySelectorAll(sel)].map((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
      });
    return {
      scroll: (document.scrollingElement ?? document.documentElement).scrollHeight,
      inner: window.innerHeight,
      boxes: {
        card: all('[data-testid="choice"]'),
        speaker: all('.speaker-btn'),
        dot: all('[data-dot]'),
      },
    };
  });
}

async function expectFitsNow(page: Page, state: string, cardCount: number, touch: boolean): Promise<void> {
  const snap = await snapshot(page);
  const { width } = page.viewportSize() ?? { width: 0 };
  expect(snap.scroll, `${state}: page scroll height`).toBeLessThanOrEqual(snap.inner + 1);
  expect(snap.boxes['card'], `${state}: card count`).toHaveLength(cardCount);
  expect(snap.boxes['speaker']?.length, `${state}: speaker`).toBeGreaterThan(0);
  expect(snap.boxes['dot']?.length, `${state}: progress dots`).toBeGreaterThan(0);
  for (const [name, list] of Object.entries(snap.boxes)) {
    for (const [i, b] of list.entries()) {
      expect(b.top, `${state} ${name} ${i} top`).toBeGreaterThanOrEqual(-0.5);
      expect(b.left, `${state} ${name} ${i} left`).toBeGreaterThanOrEqual(-0.5);
      expect(b.bottom, `${state} ${name} ${i} bottom`).toBeLessThanOrEqual(snap.inner + 0.5);
      expect(b.right, `${state} ${name} ${i} right`).toBeLessThanOrEqual(width + 0.5);
      if (touch && name === 'card') expect(b.height, `${state} card ${i} touch height`).toBeGreaterThanOrEqual(56);
    }
  }
}

for (const mode of SPEECH) {
  for (const { grade, pack, cards: cardCount } of GRADE_CASES) {
    for (const size of SIZES) {
      test.describe(`${mode} grade ${grade} ${size.width}×${size.height}`, () => {
        test.use({ viewport: size });

        test('listen game: ready, asking, wrong and correct states all fit the first screen', async ({ page }) => {
          await setFixedTime(page, NOON);
          await fakeSpeech(page, mode);
          await seed(page, { [PROFILE_KEY]: profileJson(grade) });
          await page.goto(`/play/listen/${pack}`);
          const start = page.getByTestId('start-round');
          await expect(start).toBeVisible();
          await waitForSettled(start);
          const ready = await page.evaluate(() => ({
            scroll: (document.scrollingElement ?? document.documentElement).scrollHeight,
            inner: window.innerHeight,
            bottom: document.querySelector('[data-testid="start-round"]')?.getBoundingClientRect().bottom ?? 0,
          }));
          expect(ready.scroll, 'ready: page scroll height').toBeLessThanOrEqual(ready.inner + 1);
          expect(ready.bottom, 'ready: start button bottom').toBeLessThanOrEqual(ready.inner + 0.5);

          await startRound(page);
          const cards = page.getByTestId('choice');
          await expect(cards).toHaveCount(cardCount);
          await waitForSettled(cards.last());
          await expectFitsNow(page, 'asking', cardCount, true);

          // wrong: gentle shake + "try again" bubble
          await (await wrongCard(page)).click();
          await expect(page.locator('[data-testid="choice"][data-state="wrong"]').first()).toBeVisible();
          await expectFitsNow(page, 'wrong', cardCount, true);

          // correct: stars fly, cards stay until the next question
          await (await answerCard(page)).click();
          await expect(page.locator('[data-testid="choice"][data-state="correct"]').first()).toBeVisible();
          await expectFitsNow(page, 'correct', cardCount, false);
          await expect(listen(page)).toBeVisible();
        });
      });
    }
  }
}

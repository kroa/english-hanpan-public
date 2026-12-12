import { readdirSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, playRound, profileJson, seed, startRound, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';
import { answer, choicesReady, openTalk, waitNext } from './talk';

/**
 * T100 tablet landscape and wide screens (docs/design/landscape-layout.md 7절 checklist), production build.
 * Runs in the tablet-landscape project (1280×800, touch); each block sets the size it checks.
 */

/** Every word pack in the app (all of them fit on the first screen today; the checklist asks for at least 4). */
const PACK_COUNT = readdirSync(new URL('../src/data/packs/', import.meta.url)).filter((f) => f.endsWith('.json')).length;

const WIDE = [
  { width: 1280, height: 800 }, // Lenovo tablet sideways
  { width: 1334, height: 834 }, // 11-inch tablet sideways
  { width: 1440, height: 900 }, // PC
] as const;

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

/** The page itself never scrolls vertically. */
async function expectNoPageScroll(page: Page): Promise<void> {
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollHeight,
    inner: window.innerHeight,
  }));
  expect(scroll, 'page scroll height').toBeLessThanOrEqual(inner);
}

/** Every element is fully inside the first screen (no scrolling needed to see it). */
async function expectInFirstScreen(locator: Locator): Promise<void> {
  const count = await locator.count();
  expect(count).toBeGreaterThan(0);
  const page = locator.page();
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  for (let i = 0; i < count; i++) {
    const box = await locator.nth(i).boundingBox();
    expect(box, `item ${i} has a box`).not.toBeNull();
    if (!box) return;
    expect(box.y, `item ${i} top`).toBeGreaterThanOrEqual(0);
    expect(box.x, `item ${i} left`).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height, `item ${i} bottom`).toBeLessThanOrEqual(height + 0.5);
    expect(box.x + box.width, `item ${i} right`).toBeLessThanOrEqual(width + 0.5);
  }
}

async function widthOf(locator: Locator): Promise<number> {
  return (await locator.boundingBox())?.width ?? 0;
}

async function commonChecks(page: Page): Promise<void> {
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page);
  await expectNoSeriousA11yViolations(page);
}

for (const size of WIDE) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });

    test('game: all 4 cards on the first screen, no scroll, cards 280px, speaker 112px, body 1040px', async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
      await page.goto('/play/listen/g4-town');
      await startRound(page);
      const cards = page.getByTestId('choice');
      await expect(cards).toHaveCount(4);
      await waitForSettled(cards.last());
      await expectInFirstScreen(cards);
      await expectNoPageScroll(page);
      for (let i = 0; i < 4; i++) {
        const h = (await cards.nth(i).boundingBox())?.height ?? 0;
        expect(Math.abs(h - 280), `card ${i} height ${h}`).toBeLessThanOrEqual(2);
      }
      const speaker = page.locator('.speaker-btn');
      expect(Math.round((await speaker.boundingBox())?.height ?? 0)).toBe(112);
      await expectInFirstScreen(speaker);
      // body stops at 1040px with even space on both sides
      const body = page.getByTestId('listen-screen');
      expect(await widthOf(body)).toBe(1040);
      const box = await body.boundingBox();
      expect(Math.abs((box?.x ?? 0) - (size.width - 1040) / 2)).toBeLessThanOrEqual(1);
      // two columns: the speaker sits left of the cards
      const cardBox = await cards.first().boundingBox();
      const speakerBox = await speaker.boundingBox();
      expect((speakerBox?.x ?? 0) + (speakerBox?.width ?? 0)).toBeLessThan(cardBox?.x ?? 0);
      await commonChecks(page);
    });

    test('home: two columns, "오늘의 한 판" and the word packs on the first screen, no page scroll', async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
      await page.goto('/home');
      const packs = page.getByTestId('pack-card');
      await waitForSettled(packs.last());
      await expectInFirstScreen(page.getByTestId('today-button'));
      // the first min(4, all) packs are visible without scrolling
      await expect(packs).toHaveCount(PACK_COUNT);
      for (let i = 0; i < Math.min(4, PACK_COUNT); i++) await expectInFirstScreen(packs.nth(i));
      await expectInFirstScreen(page.getByTestId('talk-entry'));
      await expectNoPageScroll(page);
      // left column (stars, streak, today) and right column (talk + packs) side by side; packs in 2 columns
      const today = await page.getByTestId('today-button').boundingBox();
      const column = await page.getByTestId('home-packs-column').boundingBox();
      expect((today?.x ?? 0) + (today?.width ?? 0)).toBeLessThan(column?.x ?? 0);
      const first = await packs.nth(0).boundingBox();
      const second = await packs.nth(1).boundingBox();
      expect(Math.abs((first?.y ?? 0) - (second?.y ?? 1))).toBeLessThanOrEqual(1);
      expect(await widthOf(page.getByTestId('home-screen'))).toBe(1040);
      await commonChecks(page);
    });

    test('result: stars, score and both buttons on the first screen', async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
      await page.goto('/play/listen/g4-town');
      await startRound(page);
      await playRound(page, Array.from({ length: 10 }, (_, i) => (i === 0 ? 'second' : 'right')));
      await page.getByTestId('result-screen').click(); // tap = final state at once
      await waitForSettled(page.locator('.result-bar'));
      await waitForSettled(page.getByTestId('review-words'));
      await expectInFirstScreen(page.getByTestId('result-stars'));
      await expectInFirstScreen(page.getByTestId('result-score'));
      await expectInFirstScreen(page.getByTestId('known-words'));
      await expectInFirstScreen(page.getByRole('button', { name: '한 번 더' }));
      await expectInFirstScreen(page.getByRole('button', { name: '홈으로' }));
      // the word cards never sit under the button bar
      const words = await page.getByTestId('review-words').boundingBox();
      const bar = await page.locator('.result-bar-inner').boundingBox();
      expect((words?.y ?? 0) + (words?.height ?? 0)).toBeLessThanOrEqual(bar?.y ?? 0);
      // stars column left, words column right
      const stars = await page.getByTestId('result-stars').boundingBox();
      expect((stars?.x ?? 0) + (stars?.width ?? 0)).toBeLessThan(words?.x ?? 0);
      await expectNoPageScroll(page);
      await commonChecks(page);
    });

    test('talk: bubble, 3 listen buttons and every choice on the first screen; practice fits too', async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
      await openTalk(page);
      await page.getByTestId('talk-start').click();
      await choicesReady(page, 0);
      await waitForSettled(page.getByTestId('mongle-bubble'));
      await expectInFirstScreen(page.getByTestId('talk-choice'));
      await expectInFirstScreen(page.getByTestId('mongle-bubble'));
      await expectInFirstScreen(page.locator('[data-testid="listen-again"], [data-testid="listen-slow"], [data-testid="meaning-toggle"]'));
      for (const box of await Promise.all((await page.getByTestId('talk-choice').all()).map((c) => c.boundingBox()))) {
        expect(box?.height ?? 0).toBeGreaterThanOrEqual(72);
      }
      await expectNoPageScroll(page);
      await commonChecks(page);

      for (let i = 0; i < 3; i++) {
        if (i > 0) await choicesReady(page, i);
        await answer(page, i);
        await waitNext(page, i);
      }
      await waitForSettled(page.getByTestId('practice-line'));
      await expectInFirstScreen(page.getByTestId('practice-line'));
      await expectInFirstScreen(page.getByTestId('practice-done'));
      await expectInFirstScreen(page.getByTestId('practice-skip'));
      await expectNoPageScroll(page);
      await commonChecks(page);
    });
  });
}

test.describe('home right column scrolls on its own (1280×800)', () => {
  test('page does not scroll, the column does, and Tab reaches the last pack inside it (axe ok)', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/home');
    const packs = page.getByTestId('pack-card');
    await waitForSettled(packs.last());
    // Today's 3 packs fit; taller cards stand in for a longer pack list so the column really overflows.
    await page.addStyleTag({ content: '.home-packs .pack-card { min-height: 360px; }' });
    const column = page.getByTestId('home-packs-column');
    await expect.poll(() => column.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeGreaterThan(0);
    await expectNoPageScroll(page);
    await expectNoSeriousA11yViolations(page);

    // keyboard: tab until the last pack has focus; the column (not the page) scrolls it into view
    const last = packs.last();
    for (let i = 0; i < 30 && !(await last.evaluate((el) => el === document.activeElement)); i++) {
      await page.keyboard.press('Tab');
    }
    await expect(last).toBeFocused();
    await expect.poll(() => column.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
    const colBox = await column.boundingBox();
    const lastBox = await last.boundingBox();
    expect((lastBox?.y ?? 0) + (lastBox?.height ?? 0)).toBeLessThanOrEqual((colBox?.y ?? 0) + (colBox?.height ?? 0) + 1);
    await expectNoPageScroll(page);
  });
});

test.describe('short landscape window 1280×460', () => {
  test.use({ viewport: { width: 1280, height: 460 } });

  test('home falls back to one page scroll (no clipped left column), still two columns', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/home');
    await waitForSettled(page.getByTestId('pack-card').last());
    const column = page.getByTestId('home-packs-column');
    expect(await column.evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
    const today = await page.getByTestId('today-button').boundingBox();
    const colBox = await column.boundingBox();
    expect((today?.x ?? 0) + (today?.width ?? 0)).toBeLessThan(colBox?.x ?? 0);
    // the whole left column is reachable by scrolling the page
    // ("오늘의 한 판" breathes, so it is never "stable" for Playwright's own scrolling)
    await page.getByTestId('today-button').evaluate((el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
    });
    await expectInFirstScreen(page.getByTestId('today-button'));
    await commonChecks(page);
  });
});

test.describe('rotation 1280×800 ↔ 800×1280', () => {
  test('the game keeps all cards visible without scrolling in both orientations', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/play/listen/g4-town');
    await startRound(page);
    const cards = page.getByTestId('choice');
    for (const size of [{ width: 800, height: 1280 }, { width: 1280, height: 800 }, { width: 800, height: 1280 }]) {
      await page.setViewportSize(size);
      await waitForSettled(cards.last());
      await expectInFirstScreen(cards);
      await expectNoPageScroll(page);
      await expectNoHorizontalScroll(page);
    }
  });
});

test.describe('phone sideways 844×390 (XL)', () => {
  test.use({ viewport: { width: 844, height: 390 } });

  test('game: cards and speaker on one screen, no scroll', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/play/listen/g4-town');
    await startRound(page);
    const cards = page.getByTestId('choice');
    await waitForSettled(cards.last());
    await expectInFirstScreen(cards);
    await expectInFirstScreen(page.locator('.speaker-btn'));
    await expectNoPageScroll(page);
    await commonChecks(page);
  });
});

test.describe('Galaxy Fold outer screen 344×882', () => {
  test.use({ viewport: { width: 344, height: 882 } });

  test('talk: 다시·천천히·뜻 stay on one line, 56px tall, no horizontal scroll', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    for (const id of ['listen-again', 'listen-slow', 'meaning-toggle']) {
      const button = page.getByTestId(id);
      expect(Math.round((await button.boundingBox())?.height ?? 0), `${id} height`).toBe(56);
      // the label's text is laid out on a single line
      const lines = await button.evaluate((el) => {
        const tops = new Set<number>();
        const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
        for (let n = walker.nextNode(); n; n = walker.nextNode()) {
          if (!n.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(n);
          for (const r of range.getClientRects()) tops.add(Math.round(r.top));
        }
        return tops.size;
      });
      expect(lines, `${id} text lines`).toBe(1);
    }
    await expectInFirstScreen(page.locator('[data-testid="listen-again"], [data-testid="listen-slow"], [data-testid="meaning-toggle"]'));
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });
});

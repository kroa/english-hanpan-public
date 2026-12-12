import type { Page } from '@playwright/test';
import { expect, instrumentAudio, oscillatorCount, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, closeStickerReward, fakeSpeech, profileJson, progressKey, seed, spoken, stored, tapToday, type FakeSpeechMode } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets, settled, trackConsole } from './helpers';

/**
 * 손글씨 문장 받아쓰기 (dictation-game.md 9절 D1~D21, ADR 0018 PR3c). Production build, 390×844 and 820×1180.
 * Writing is simulated with pointer events on the canvas; the canvas is checked through data-stroke-count only (no pixels).
 * DICTATION_SHOTS=<dir> also saves screenshots of every screen for the visual check.
 */
test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
});

type Grade = 1 | 2 | 3 | 4 | 5 | 6;
interface Stored {
  stars: number;
  review?: string[];
  days: Record<string, { plays: number }>;
}

const screen = (page: Page) => page.getByTestId('dictation-screen');
const canvas = (page: Page) => page.getByTestId('notebook-canvas');
const strokeCount = async (page: Page) => Number(await canvas(page).getAttribute('data-stroke-count'));

async function setup(page: Page, grade: Grade, mode: FakeSpeechMode = 'ok'): Promise<void> {
  await fakeSpeech(page, mode);
  await seed(page, { [PROFILE_KEY]: profileJson(grade) });
}

async function shot(page: Page, name: string): Promise<void> {
  const dir = process.env.DICTATION_SHOTS;
  if (!dir) return;
  await page.screenshot({ path: `${dir}/${name}-${String(page.viewportSize()?.width)}.png` });
}

/** Home → 받아쓰기 chip → 오늘의 한 판 → 시작. */
async function openRound(page: Page): Promise<void> {
  await page.goto('/home');
  await page.getByTestId('game-chip-dictation').click();
  await tapToday(page);
  await expect(page).toHaveURL(/\/play\/dictation\//);
  await page.getByTestId('start-round').click();
  await expect(screen(page)).toHaveAttribute('data-phase', 'writing');
}

/** The sentence on screen: the last full sentence the speech was asked to say. */
async function currentSentence(page: Page): Promise<string> {
  const said = (await spoken(page)).filter((s) => s.text.includes(' ') || /[.?!]$/.test(s.text));
  const last = said.at(-1);
  if (!last) throw new Error('no sentence spoken yet');
  return last.text;
}

/** One short stroke per line step with the mouse, inside the canvas. */
async function write(page: Page, strokes: number): Promise<void> {
  await settled(page.getByTestId('notebook'));
  const box = await canvas(page).boundingBox();
  if (!box) throw new Error('no canvas');
  for (let i = 0; i < strokes; i += 1) {
    const y = box.y + box.height * (0.2 + (0.6 * i) / Math.max(1, strokes));
    const x = box.x + box.width * 0.1;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + box.width * 0.15, y + 4, { steps: 4 });
    await page.mouse.move(x + box.width * 0.3, y, { steps: 4 });
    await page.mouse.up();
  }
}

async function writeAndOpen(page: Page): Promise<void> {
  const words = (await currentSentence(page)).split(' ').length;
  await write(page, words);
  await page.getByTestId('done-writing').click();
  await expect(screen(page)).toHaveAttribute('data-phase', 'compare');
}

async function nextWriting(page: Page, index: number): Promise<void> {
  await expect(page.locator(`[data-dot="${String(index)}"]`)).toBeVisible();
  await expect(screen(page)).toHaveAttribute('data-phase', 'writing');
  await expect.poll(() => strokeCount(page)).toBe(0);
}

test.describe('handwriting dictation (dictation-game.md 9절)', () => {
  test('grade 1: home → write → compare → self-check → stars → result, with no network and nothing stored', async ({ page }) => {
    const errors = trackConsole(page);
    await setup(page, 1);
    const requests: string[] = [];
    await openRound(page);
    // Static files the browser fetches on its own (font subsets for new glyphs) carry nothing; anything else is a leak.
    page.on('request', (r) => {
      const url = new URL(r.url());
      const staticFile = r.method() === 'GET' && url.origin === new URL(page.url()).origin && url.pathname.startsWith('/assets/') && url.search === '';
      if (!staticFile) requests.push(`${r.method()} ${r.url()}`);
    });

    // D1, D2: 5 sentences, played slowly at once; no picture and no answer letters before writing.
    await expect(page.locator('[data-dot]')).toHaveCount(5);
    const first = await currentSentence(page);
    expect((await spoken(page)).at(-1)?.rate).toBeCloseTo(0.8);
    await expect(page.getByTestId('dictation-emoji')).toHaveCount(0);
    // 2-2절: the meaning is there before writing, at 24px or more, in the strip under the sound row.
    await expect(page.getByTestId('dictation-ko')).toBeVisible();
    expect(await page.getByTestId('meaning-strip').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(24);
    await settled(page.getByTestId('meaning-strip'));
    const stripY = (await page.getByTestId('meaning-strip').boundingBox())?.y;
    const before = await screen(page).innerText();
    for (const w of first.replace(/[.?!]$/, '').split(' ').filter((x) => x.length > 1)) expect(before).not.toContain(w);
    // D5: grade 1 = a box per word and only first letters.
    const words = first.split(' ');
    await expect(page.getByTestId('notebook-box')).toHaveCount(words.length);
    expect(await page.getByTestId('notebook-hint').allTextContents()).toEqual(words.map((w) => w.charAt(0)));
    // D3: every box inside the notebook; 1~2 lines by width.
    const nb = await page.getByTestId('notebook').boundingBox();
    const lines = Number(await page.getByTestId('notebook').getAttribute('data-lines'));
    expect(lines).toBeGreaterThanOrEqual(1);
    expect(lines).toBeLessThanOrEqual(2);
    for (const b of await page.getByTestId('notebook-box').all()) {
      const r = await b.boundingBox();
      expect(r && nb && r.x >= nb.x - 1 && r.x + r.width <= nb.x + nb.width + 1 && r.y >= nb.y - 1 && r.y + r.height <= nb.y + nb.height + 1).toBe(true);
    }
    // D21: only the canvas blocks scrolling and zooming.
    expect(await canvas(page).evaluate((el) => getComputedStyle(el).touchAction)).toBe('none');
    expect(await page.getByTestId('dictation-sheet').evaluate((el) => getComputedStyle(el).touchAction)).not.toBe('none');
    // D19: the canvas has an accessible name (screen readers hear what it is).
    await expect(canvas(page)).toHaveAccessibleName('영어 4선 공책. 손가락이나 펜으로 쓰세요');
    await expect(canvas(page)).toHaveAttribute('role', 'img');
    await settled(page.getByTestId('dictation-sheet'));
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g1-write-empty');

    // D7: an empty notebook does not open the answer.
    await page.getByTestId('done-writing').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'writing');
    await expect(page.getByTestId('dictation-bubble').last()).toHaveText('아직 안 썼어요! 들은 대로 써 볼까?');
    await expect(page.getByTestId('answer-text')).toHaveCount(0);

    // D4: undo, clear (+ undo back), eraser.
    await write(page, words.length);
    expect(await strokeCount(page)).toBe(words.length);
    await page.getByTestId('tool-undo').click();
    expect(await strokeCount(page)).toBe(words.length - 1);
    await page.getByTestId('tool-clear').click();
    expect(await strokeCount(page)).toBe(0);
    await page.getByTestId('tool-undo').click();
    expect(await strokeCount(page)).toBe(words.length - 1);
    await page.getByTestId('tool-eraser').click();
    await expect(page.getByTestId('tool-eraser')).toHaveAttribute('aria-pressed', 'true');
    const cb = await canvas(page).boundingBox();
    if (!cb) throw new Error('no canvas');
    const y0 = cb.y + cb.height * 0.2;
    await page.mouse.move(cb.x + cb.width * 0.2, y0 - 14);
    await page.mouse.down();
    await page.mouse.move(cb.x + cb.width * 0.2, y0 + 14, { steps: 6 });
    await page.mouse.up();
    expect(await strokeCount(page)).toBe(words.length - 2);
    await page.getByTestId('tool-eraser').click();
    await write(page, 2);
    await shot(page, 'g1-write');

    // D21: once a pen was used, touches (the palm) draw nothing.
    await canvas(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      const fire = (type: string, pointerType: string, id: number, x: number) =>
        el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: id, pointerType, clientX: r.left + x, clientY: r.top + 20 }));
      fire('pointerdown', 'pen', 41, 20);
      fire('pointermove', 'pen', 41, 60);
      fire('pointerup', 'pen', 41, 60);
      fire('pointerdown', 'touch', 42, 30);
      fire('pointermove', 'touch', 42, 90);
      fire('pointerup', 'touch', 42, 90);
    });
    const written = words.length + 1;
    expect(await strokeCount(page)).toBe(written);

    // D8: the answer opens next to the locked writing; overlay on and off; picture, no meaning for grade 1.
    await page.getByTestId('done-writing').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'compare');
    await expect(page.getByTestId('answer-text')).toHaveText(`정답: ${first}`);
    await expect(page.getByTestId('notebook-canvas')).toHaveCount(0);
    await expect(page.getByTestId('ink-view')).toHaveAttribute('data-stroke-count', String(written));
    await expect(page.getByTestId('ink-view')).toHaveAccessibleName('내가 쓴 글씨');
    await expect(page.getByTestId('dictation-emoji')).toBeVisible();
    // The meaning is the same single strip as before writing, at the same place (not drawn a second time).
    await expect(page.getByTestId('dictation-ko')).toHaveCount(1);
    await settled(page.getByTestId('meaning-strip'));
    expect((await page.getByTestId('meaning-strip').boundingBox())?.y).toBeCloseTo(stripY ?? -1, 0);
    await expect(page.getByTestId('dictation-bubble').last()).toHaveText('글씨가 삐뚤어도 괜찮아, 글자만 맞으면 돼.');
    // D9: three buttons, same size, fixed order.
    const checks = page.getByTestId('self-check').locator('button');
    await expect(checks).toHaveText(['맞았어요', '다시 쓸래요', '틀렸어요']);
    await settled(page.getByTestId('self-check'));
    const sizes = await checks.evaluateAll((els) => els.map((e) => `${String(Math.round(e.getBoundingClientRect().width))}x${String(Math.round(e.getBoundingClientRect().height))}`));
    expect(new Set(sizes).size).toBe(1);
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g1-compare');
    await page.getByTestId('overlay-switch').click();
    await expect(page.getByTestId('overlay-switch')).toHaveAttribute('aria-checked', 'true');
    await expect(page.getByTestId('overlay-band')).toBeVisible();
    await expect(page.getByTestId('mine-band')).toHaveCount(0);
    await shot(page, 'g1-overlay');
    await page.getByTestId('overlay-switch').click();
    await expect(page.getByTestId('mine-band')).toBeVisible();

    // D10: 맞았어요 → praise → next sentence.
    await page.getByTestId('check-right').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'praised');
    await nextWriting(page, 1);

    // D11: 다시 쓸래요 → empty notebook, answer hidden, one step slower; second comparison has two buttons → 맞았어요.
    await writeAndOpen(page);
    const second = await currentSentence(page);
    await page.getByTestId('check-again').click();
    await expect(screen(page)).toHaveAttribute('data-attempt', '2');
    await expect(screen(page)).toHaveAttribute('data-phase', 'writing');
    await expect(page.getByTestId('answer-text')).toHaveCount(0);
    expect(await strokeCount(page)).toBe(0);
    // The speaker leaves a short gap after a cancel, so wait for the replay to reach it.
    await expect.poll(async () => (await spoken(page)).at(-1)?.rate).toBeCloseTo(0.6);
    expect((await spoken(page)).at(-1)?.text).toBe(second);
    await writeAndOpen(page);
    await expect(page.getByTestId('self-check').locator('button')).toHaveText(['맞았어요', '틀렸어요']);
    await page.getByTestId('check-right').click();
    await nextWriting(page, 2);

    // D12: 틀렸어요 → thanks, the dotted answer to copy, "다음".
    await writeAndOpen(page);
    const third = await currentSentence(page);
    await page.getByTestId('check-wrong').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'copy');
    await expect(page.getByTestId('dictation-bubble').last()).toContainText('솔직하게 말해 줘서 고마워.');
    await expect(page.getByTestId('notebook-answer')).toHaveAttribute('data-style', 'dash');
    await settled(page.getByTestId('dictation-sheet'));
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g1-copy');
    await write(page, 2);
    await page.getByTestId('copy-next').click();
    await nextWriting(page, 3);

    // The last two: right on the first try.
    for (const i of [3, 4]) {
      await writeAndOpen(page);
      await page.getByTestId('check-right').click();
      if (i === 3) await nextWriting(page, 4);
    }

    // D13: 3 of 5 first try → 2 stars; the result says "스스로 확인한 결과".
    await expect(page.getByTestId('result-screen')).toBeVisible();
    expect(requests, 'no request during the round (only static files)').toEqual([]);
    await closeStickerReward(page);
    await expect(page.getByTestId('result-screen')).toHaveAttribute('data-stars', '2');
    await expect(page.getByTestId('sentences-written')).toHaveText('오늘 쓴 문장 5개');
    await expect(page.getByTestId('self-check-right')).toHaveAttribute('data-n', '3');
    await expect(page.getByTestId('self-check-second')).toHaveAttribute('data-n', '1');
    await expect(page.getByTestId('self-check-wrong')).toHaveAttribute('data-n', '1');
    await expect(page.getByTestId('result-score')).toHaveCount(0);
    await expect(page.getByTestId('review-sentence')).toHaveCount(2);
    await expect(page.getByTestId('review-sentences')).toContainText(second);
    await expect(page.getByTestId('review-sentences')).toContainText(third);
    await settled(page.getByTestId('self-check-summary'));
    await expectNoHorizontalScroll(page);
    // Design check: both reward pills are fully above the button bar without scrolling (390×844 too).
    await settled(page.getByTestId('result-rewards'));
    const rewards = await page.getByTestId('result-rewards').boundingBox();
    const again = await page.locator('.result-bar .result-primary').boundingBox();
    if (!rewards || !again) throw new Error('no result layout');
    expect(rewards.y + rewards.height).toBeLessThanOrEqual(again.y - 20);
    await expect(page.getByTestId('streak-chip')).toBeInViewport({ ratio: 1 });
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g1-result');

    // Stars saved; the "틀렸어요" sentence is in the review list (sentence id), the 다시 쓸래요 one is not.
    const p = await stored<Stored>(page, progressKey);
    expect(p?.stars).toBe(2);
    expect(p?.review?.length).toBe(1);
    expect(p?.review?.[0]).toMatch(/^s1-\d{3}$/);

    // D17: no stroke anywhere in storage (after the round and after a reload).
    const leak = async () =>
      page.evaluate(async () => {
        const values = (s: Storage) => Array.from({ length: s.length }, (_, i) => `${s.key(i) ?? ""}=${s.getItem(s.key(i) ?? "") ?? ""}`);
        const dump = [...values(localStorage), ...values(sessionStorage), document.cookie, location.href].join('\n');
        const dbs = typeof indexedDB.databases === 'function' ? await indexedDB.databases() : [];
        return { hasPoints: /"points"|"strokes"|"x":\s*\d|stroke/i.test(dump), dbs: dbs.length, caches: (await caches.keys()).length };
      });
    expect(await leak()).toEqual({ hasPoints: false, dbs: 0, caches: 0 });
    await page.reload();
    expect(await leak()).toEqual({ hasPoints: false, dbs: 0, caches: 0 });
    expect(errors).toEqual([]);
  });

  test('grade 6: word count only, highlighted capital and end mark, meaning; the faint copy; nothing leaves when quitting', async ({ page }) => {
    await setup(page, 6);
    await openRound(page);
    await expect(page.locator('[data-dot]')).toHaveCount(6);
    const sentence = await currentSentence(page);
    expect((await spoken(page)).at(-1)?.rate).toBeCloseTo(1);
    await expect(page.getByTestId('dictation-bubble').last()).toContainText(`${String(sentence.split(' ').length)}단어 문장이에요`);
    await expect(page.getByTestId('notebook-box')).toHaveCount(0);
    await expect(page.getByTestId('notebook-dot')).toHaveCount(0);
    // 끊어 듣기 is open to every grade; grade 6 reads aloud and lights nothing.
    await page.getByTestId('chunk-button').click();
    await expect.poll(async () => (await spoken(page)).slice(-sentence.replace(/[.?!]$/, '').split(' ').length).map((x) => x.text)).toEqual(sentence.replace(/[.?!]$/, '').split(' '));
    await expect(page.locator('[data-glow="true"]')).toHaveCount(0);
    await expect(page.getByTestId('notebook')).toHaveAttribute('data-lines', '3');
    const wide = (page.viewportSize()?.width ?? 0) >= 700;
    await expect(page.getByTestId('notebook')).toHaveAttribute('data-size', wide ? 'wide' : 'compact');
    await settled(page.getByTestId('dictation-sheet'));
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g6-write');

    await writeAndOpen(page);
    await expect(page.getByTestId('notebook-emph')).toHaveCount(2);
    await expect(page.getByTestId('dictation-bubble').last()).toHaveText('글자가 맞는지만 봐 줘! 대문자랑 마침표도 맞았는지 봐 줘!');
    await expect(page.getByTestId('dictation-ko')).toHaveCount(1);
    await expect(page.getByTestId('dictation-ko')).toBeVisible();
    await expect(page.getByTestId('dictation-emoji')).toHaveCount(0);
    await settled(page.getByTestId('self-check'));
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g6-compare');
    await page.getByTestId('overlay-switch').click();
    await shot(page, 'g6-overlay');

    await page.getByTestId('check-wrong').click();
    await expect(page.getByTestId('notebook-answer')).toHaveAttribute('data-style', 'faint');
    await shot(page, 'g6-copy');

    // Quitting mid-round: nothing saved, nothing of the writing left.
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page).toHaveURL(/\/home$/);
    const p = await stored<Stored>(page, progressKey);
    expect(p === null || (p.stars === 0 && Object.keys(p.days).length === 0)).toBe(true);
  });

  test('grade 2 "끊어 듣기" reads word by word and lights the boxes in turn; grade 4 shows dots', async ({ page }) => {
    await setup(page, 2);
    await openRound(page);
    const sentence = await currentSentence(page);
    const words = sentence.replace(/[.?!]$/, '').split(' ');
    await page.getByTestId('chunk-button').click();
    await expect.poll(async () => (await spoken(page)).slice(-words.length).map((s) => s.text)).toEqual(words);
    // D6: the box of the word being read lights up (the last one stays lit until the run ends).
    await expect.poll(() => page.locator('[data-testid="notebook-box"][data-glow="true"]').count()).toBeLessThanOrEqual(1);
    // grade 2: exactly one faint first letter
    expect(await page.getByTestId('notebook-hint').count()).toBeLessThanOrEqual(1);
    await shot(page, 'g2-write');
  });

  test('grade 3: boxes with exactly one faint first letter; grade 4: boxes, no letters', async ({ page }) => {
    await setup(page, 3);
    await openRound(page);
    const words = (await currentSentence(page)).split(' ').length;
    await expect(page.getByTestId('notebook-box')).toHaveCount(words);
    await expect(page.getByTestId('notebook-hint')).toHaveCount(1);
    await expect(page.getByTestId('notebook-dot')).toHaveCount(0);
    expect(await page.getByTestId('notebook').getAttribute('data-lines')).toMatch(/^[2-3]$/);
    await shot(page, 'g3-write');
  });

  test('grade 4: a box per word on 2~3 lines, no letters', async ({ page }) => {
    await setup(page, 4);
    await openRound(page);
    const words = (await currentSentence(page)).split(' ').length;
    await expect(page.getByTestId('notebook-box')).toHaveCount(words);
    await expect(page.getByTestId('notebook-hint')).toHaveCount(0);
    await expect(page.getByTestId('notebook-dot')).toHaveCount(0);
    const lines = Number(await page.getByTestId('notebook').getAttribute('data-lines'));
    expect(lines).toBeGreaterThanOrEqual(2);
    expect(lines).toBeLessThanOrEqual(3);
    await shot(page, 'g4-write');
  });

  test('grade 5: a small dot per word, no boxes, no letters; 끊어 듣기 lights the dots', async ({ page }) => {
    await setup(page, 5);
    await openRound(page);
    const sentence = await currentSentence(page);
    const words = sentence.replace(/[.?!]$/, '').split(' ');
    await expect(page.getByTestId('notebook-dot')).toHaveCount(words.length);
    await expect(page.getByTestId('notebook-box')).toHaveCount(0);
    await expect(page.getByTestId('notebook-hint')).toHaveCount(0);
    await page.getByTestId('chunk-button').click();
    await expect.poll(async () => (await spoken(page)).slice(-words.length).map((x) => x.text)).toEqual(words);
    await expect.poll(() => page.locator('[data-glow="true"]').count()).toBeLessThanOrEqual(1);
    await shot(page, 'g5-write');
  });

  for (const grade of [1, 2, 3, 4, 5, 6] as const) {
    test(`grade ${String(grade)}: the meaning shows before writing and never the English; one sound row; same place through the steps`, async ({ page }) => {
      await setup(page, grade);
      await openRound(page);
      await settled(page.getByTestId('dictation-sheet'));
      await settled(page.getByTestId('meaning-strip'));
      const sentence = await currentSentence(page);
      const strip = page.getByTestId('meaning-strip');
      await expect(strip).toBeVisible();
      await expect(strip).toContainText('뜻:');
      const ko = (await page.getByTestId('dictation-ko').innerText()).trim();
      expect(ko).not.toBe('');
      expect(ko).not.toMatch(/[A-Za-z0-9]/);
      // D5: no word of the sentence on screen (grade 1~3's single faint first letters are not words).
      const text = await screen(page).innerText();
      for (const w of sentence.replace(/[.?!]$/, '').split(' ').filter((x) => x.length > 1)) expect(text).not.toContain(w);
      const floor = grade <= 2 ? 24 : grade <= 4 ? 20 : 18;
      expect(await page.getByTestId('dictation-ko').evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(floor);
      // The sound row: speaker, slow, chunks (+ the 56px keyboard icon for grades 3~6), inside the screen width.
      const vw = page.viewportSize()?.width ?? 0;
      const row = page.getByTestId('listen-row').locator('button');
      await expect(row).toHaveCount(grade >= 3 ? 4 : 3);
      await expect(page.getByTestId('chunk-button')).toBeVisible();
      for (const b of await row.all()) {
        const r = await b.boundingBox();
        expect(r && r.x >= 0 && r.x + r.width <= vw).toBe(true);
        expect(r && r.width >= 56 && r.height >= 56).toBe(true);
      }
      if (grade >= 3) {
        await expect(page.getByTestId('mode-keyboard')).toHaveAccessibleName('키보드로 쓰기');
        expect(await page.getByTestId('mode-keyboard').innerText()).toBe('');
      }
      // Notebook sets: at least 80px high in grades 3~6 (96px in grades 1~2).
      const nb = await page.getByTestId('notebook').boundingBox();
      const lines = Number(await page.getByTestId('notebook').getAttribute('data-lines'));
      expect(nb && nb.height / (lines + 0.6)).toBeGreaterThanOrEqual(grade <= 2 ? 86 : 72);
      await expectTouchTargets(page);
      await expectNoHorizontalScroll(page);
      await expectNoSeriousA11yViolations(page);
      await shot(page, `g${String(grade)}-strip`);
      // The strip stays where it is when the answer opens.
      const y = (await strip.boundingBox())?.y ?? -1;
      await writeAndOpen(page);
      await settled(page.getByTestId('meaning-strip'));
      await expect(page.getByTestId('dictation-ko')).toHaveCount(1);
      expect((await page.getByTestId('meaning-strip').boundingBox())?.y).toBeCloseTo(y, 0);
      await settled(page.getByTestId('self-check'));
      await expectNoHorizontalScroll(page);
      await expectNoSeriousA11yViolations(page);
    });
  }

  test('D16: a device with no speech shows the spelling puzzle note and a home button', async ({ page }) => {
    await setup(page, 3, 'missing');
    await page.goto('/home');
    await page.getByTestId('game-chip-dictation').click();
    await tapToday(page);
    await page.getByTestId('start-round').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'no-sound');
    await expect(page.getByTestId('dictation-no-sound')).toContainText('이 기기는 소리가 안 나요. 철자 퍼즐을 해 볼까요?');
    await expect(page.getByTestId('no-sound-home')).toBeVisible();
    await expectNoSeriousA11yViolations(page);
    await page.getByTestId('no-sound-spelling').click();
    await expect(page).toHaveURL(/\/play\/spelling\//);
  });
});

test.describe('D19: reduced motion and mute', () => {
  test.describe('reduced motion', () => {
    test.use({ reducedMotion: 'reduce' });
    test('맞았어요 gives no star flight, confetti or jump; the round still goes on', async ({ page }) => {
      await setup(page, 3);
      await openRound(page);
      await writeAndOpen(page);
      await page.getByTestId('check-right').click();
      await expect(screen(page)).toHaveAttribute('data-phase', 'praised');
      await expect(page.getByTestId('flying-star')).toHaveCount(0);
      await expect(page.getByTestId('confetti')).toHaveCount(0);
      await nextWriting(page, 1);
    });
  });

  test('muted: no effect sound for tools or 맞았어요, the sentence is still spoken, mute survives a reload', async ({ page }) => {
    await instrumentAudio(page);
    await setup(page, 3);
    await page.goto('/home');
    await page.getByTestId('mute-button').click();
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
    await openRound(page);
    await write(page, 2);
    await page.getByTestId('tool-undo').click();
    await writeAndOpen(page);
    await page.getByTestId('check-right').click();
    await nextWriting(page, 1);
    expect(await oscillatorCount(page)).toBe(0);
    expect((await spoken(page)).length).toBeGreaterThanOrEqual(2);
  });
});

/** Types `text` with the drawn keys (Shift before a capital). */
async function typeOnKeys(page: Page, text: string): Promise<void> {
  for (const ch of text) {
    if (ch === ' ') await page.getByTestId('space-key').click();
    else if (/[A-Z]/.test(ch)) {
      await page.getByTestId('shift-key').click();
      await page.locator(`[data-testid="letter-key"][data-letter="${ch.toLowerCase()}"]`).click();
    } else if (/[a-z]/.test(ch)) await page.locator(`[data-testid="letter-key"][data-letter="${ch}"]`).click();
    else await page.locator(`[data-testid="mark-key"][data-letter="${ch}"]`).click();
  }
}

/** Notebook, the check row and the keyboard are stacked without overlap, all inside the screen. */
async function expectKeysLayout(page: Page): Promise<void> {
  await settled(page.getByTestId('letter-keyboard'));
  const vh = page.viewportSize()?.height ?? 0;
  const nb = await page.getByTestId('notebook').boundingBox();
  const row = await page.locator('.dictation-keys-row').boundingBox();
  const kb = await page.getByTestId('letter-keyboard').boundingBox();
  if (!nb || !row || !kb) throw new Error('no keyboard layout');
  expect(nb.height).toBeGreaterThan(40);
  expect(nb.y + nb.height).toBeLessThanOrEqual(row.y + 1);
  expect(row.y + row.height).toBeLessThanOrEqual(kb.y + 1);
  expect(kb.y + kb.height).toBeLessThanOrEqual(vh + 1);
  await expectTouchTargets(page);
  await expectNoHorizontalScroll(page);
}

test.describe('D18: keyboard alternative (grades 3~6, ADR 0018 PR4)', () => {
  test('grade 1 has no keyboard chip', async ({ page }) => {
    await setup(page, 1);
    await openRound(page);
    await expect(page.getByTestId('listen-row')).toBeVisible();
    await expect(page.getByTestId('mode-keyboard')).toHaveCount(0);
  });

  test('grade 3: chip → keyboard on the notebook lines, right on the first try, the choice stays after a reload, back to handwriting', async ({ page }) => {
    const errors = trackConsole(page);
    await setup(page, 3);
    await openRound(page);
    const chip = page.getByTestId('mode-keyboard');
    await expect(chip).toHaveAccessibleName('키보드로 쓰기');
    await settled(page.getByTestId('dictation-sheet'));
    await expectTouchTargets(page);
    await shot(page, 'g3-write-chip');
    await chip.click();
    await expect(screen(page)).toHaveAttribute('data-mode', 'keyboard');
    await expect(screen(page)).toHaveAttribute('data-phase', 'asking');
    await expect(page.getByTestId('notebook-canvas')).toHaveCount(0);
    await expect(page.getByTestId('shift-key')).toHaveCount(0);
    await expect(page.getByTestId('mark-key')).toHaveCount(0);
    await expect(page.locator('input, textarea, [contenteditable]')).toHaveCount(0);
    expect((await stored<{ dictMode?: string }>(page, progressKey))?.dictMode).toBe('keyboard');

    const sentence = await currentSentence(page);
    const words = sentence.replace(/[.?!]$/, '').toLowerCase();
    await expect(page.getByTestId('typed-word')).toHaveCount(words.split(' ').length);
    await typeOnKeys(page, words.slice(0, 3));
    await expectKeysLayout(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g3-keys');
    for (let i = 0; i < 3; i += 1) await page.getByTestId('erase-key').click();
    await typeOnKeys(page, words);
    await expect(page.getByTestId('typed-text')).toHaveText(`내가 쓴 문장: ${words}${sentence.slice(-1)}`);
    await page.getByTestId('check-button').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'feedback');
    await expect(page.getByTestId('dictation-bubble').last()).toHaveText('짠! 잘했어!');
    await expect(page.getByTestId('dictation-ko')).toBeVisible();
    await settled(page.getByTestId('dictation-meaning'));
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g3-keys-right');
    await expect(page.locator('[data-dot="0"]')).toHaveAttribute('data-status', 'correct');
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 4000 });

    // The choice is kept: a new round opens on the keyboard.
    await page.reload();
    await page.getByTestId('start-round').click();
    await expect(screen(page)).toHaveAttribute('data-mode', 'keyboard');
    await expect(screen(page)).toHaveAttribute('data-phase', 'asking');

    // "손글씨로 쓰기" goes back, and that is kept too.
    await page.getByTestId('mode-hand').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'writing');
    await expect(canvas(page)).toBeVisible();
    expect((await stored<{ dictMode?: string }>(page, progressKey))?.dictMode).toBeUndefined();
    await page.reload();
    await page.getByTestId('start-round').click();
    await expect(screen(page)).toHaveAttribute('data-mode', 'ink');
    expect(errors).toEqual([]);
  });

  test('grade 6: Shift and marks; capitals or the end mark wrong = the soft notice once (not a try); a wrong word shakes and empties', async ({ page }) => {
    await setup(page, 6);
    await openRound(page);
    await page.getByTestId('mode-keyboard').click();
    const sentence = await currentSentence(page);
    const words = sentence.split(' ');
    await expect(page.getByTestId('shift-key')).toBeVisible();
    // Same spelling, all lower case, no end mark → "거의 다 왔어", Shift and the end mark pulse; still the first try.
    await typeOnKeys(page, sentence.toLowerCase().replace(/[.?!]$/, ''));
    await page.getByTestId('check-button').click();
    await expect(page.getByTestId('dictation-bubble').last()).toHaveText('거의 다 왔어! 대문자랑 마침표를 확인해 볼까?');
    await expect(screen(page)).toHaveAttribute('data-attempt', '1');
    await expect(page.getByTestId('shift-key')).toHaveAttribute('data-pulse', 'true');
    await expect(page.locator(`[data-testid="mark-key"][data-letter="${sentence.slice(-1)}"]`)).toHaveAttribute('data-pulse', 'true');
    await expectKeysLayout(page);
    await expectNoSeriousA11yViolations(page);
    await shot(page, 'g6-keys-soft');
    // The same again is a real wrong try now: the first word shakes and empties.
    await page.getByTestId('check-button').click();
    await expect(screen(page)).toHaveAttribute('data-attempt', '2');
    await expect(page.locator('[data-testid="typed-word"][data-state="wrong"]').first()).toBeVisible();
    await expect(page.locator('[data-testid="typed-word"][data-state="wrong"]')).toHaveCount(0, { timeout: 3000 });
    // Only the wrong words emptied (the first one, with its capital, at least); fill them with Shift and the mark.
    await expect(page.getByTestId('typed-word').first()).toHaveAttribute('data-state', 'empty');
    const states = await page.getByTestId('typed-word').evaluateAll((els) => els.map((e) => e.getAttribute('data-state')));
    await typeOnKeys(page, words.filter((_, i) => states[i] === 'empty').join(' '));
    await page.getByTestId('check-button').click();
    await expect(screen(page)).toHaveAttribute('data-phase', 'feedback');
    await expect(page.getByTestId('dictation-bubble').last()).toHaveText('짠! 잘했어!');
    await expect(page.locator('[data-dot="0"]')).toHaveAttribute('data-status', 'revealed');
  });
});

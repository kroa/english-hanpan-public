import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, progressKey, seed, spoken, stored, trackApi, usageKey, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';
import { KO_LINES, SCENE, answer, choiceByText, choicesReady, openTalk, noMicrophone, practise, talk, waitNext, wrong } from './talk';

/** 몽글과 상황 대화 맛보기 (ADR 0010 6절, conversation-screens.md 10절) on the production build. */

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
  await noMicrophone(page);
});

/** Plays the scene through to the result and scrolls to the very end (viewport only, no full-page capture). */
async function resultScrolledToEnd(page: import('@playwright/test').Page, shotPath?: string) {
  await openTalk(page);
  await page.getByTestId('talk-start').click();
  for (let i = 0; i < 3; i++) {
    await choicesReady(page, i);
    await answer(page, i);
    await waitNext(page, i);
  }
  await practise(page, ['done', 'done', 'done']);
  await page.getByTestId('talk-result').click(); // tap = final state at once
  await waitForSettled(page.getByTestId('talk-again'));
  await waitForSettled(page.getByTestId('talk-words'));
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
  await page.waitForFunction(() => window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1);
  if (shotPath) await page.screenshot({ path: shotPath, animations: 'disabled' });
  return page.evaluate(() => {
    const chips = [...document.querySelectorAll('[data-testid="talk-words"] .result-chips > *')];
    const last = chips[chips.length - 1]?.getBoundingClientRect();
    const bar = document.querySelector('.result-bar')?.getBoundingClientRect();
    const inner = document.querySelector('.result-bar-inner')?.getBoundingClientRect();
    return { chipsBottom: last?.bottom ?? 0, barTop: bar?.top ?? 0, barHeight: bar?.height ?? 0, innerTop: inner?.top ?? 0 };
  });
}

const bodyHasRed = (page: import('@playwright/test').Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('[data-testid="talk-screen"] *')].some((el) => {
      const s = getComputedStyle(el);
      return [s.color, s.backgroundColor, s.borderTopColor].some((c) => {
        const m = /rgba?\((\d+), (\d+), (\d+)/.exec(c);
        if (!m) return false;
        const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])];
        return r > 200 && g < 90 && b < 90;
      });
    }),
  );

test.describe('3~4학년', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
  });

  test('home card → start → 3 turns → practice → 3 stars, saved once, not a play, no /api', async ({ page }) => {
    const api = trackApi(page);
    const problems: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' || m.type() === 'warning') problems.push(`${m.type()}: ${m.text()}`);
    });
    page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
    await page.goto('/home');
    // entry card sits between "오늘의 한 판" and "단어팩"
    const order = await page.evaluate(() => {
      const y = (sel: string) => document.querySelector(sel)?.getBoundingClientRect().top ?? -1;
      return [y('[data-testid="today-button"]'), y('[data-testid="talk-entry"]'), y('.home-section')];
    });
    expect(order[0]).toBeLessThan(order[1] ?? 0);
    expect(order[1]).toBeLessThan(order[2] ?? 0);
    await expect(page.getByTestId('talk-entry')).toHaveCount(1);
    await expect(page.getByTestId('talk-entry')).toContainText('몽글이랑 이야기해요');
    await expect(page.getByTestId('talk-entry')).toContainText('몽글이와 처음 만나 인사하기');

    await openTalk(page);
    // intro: icon, mascot, title, start; no dots yet
    await expect(page.getByTestId('progress-dots')).toHaveCount(0);
    await expect(page.getByTestId('talk-title')).toContainText('몽글이와 처음 만나 인사하기');
    await waitForSettled(page.getByTestId('talk-start'));
    const startBox = await page.getByTestId('talk-start').boundingBox();
    expect(startBox?.height).toBeGreaterThanOrEqual(72);
    expect(startBox?.width).toBeGreaterThanOrEqual(240);
    await page.getByTestId('talk-start').click();

    // first line spoken inside the tap; choices appear only after it ends
    await expect(talk(page)).toHaveAttribute('data-phase', 'turn');
    expect((await spoken(page))[0]?.text).toBe(SCENE.turns[0]?.mongle.en);
    await choicesReady(page, 0);
    await expect(page.locator('[data-dot]')).toHaveCount(4);
    await expect(page.getByTestId('talk-choice')).toHaveCount(3);
    await expect(page.getByTestId('listen-again')).toBeVisible();
    await expect(page.getByTestId('listen-slow')).toBeVisible();
    await expect(page.getByTestId('meaning-toggle')).toBeVisible();
    await expect(page.getByTestId('mute-button')).toBeVisible();

    for (let i = 0; i < 3; i++) {
      if (i > 0) await choicesReady(page, i);
      await answer(page, i);
      await expect(talk(page)).toHaveAttribute('data-feedback', 'correct');
      await expect(page.locator(`[data-dot="${i}"]`)).toHaveAttribute('data-status', 'correct');
      await expect(page.getByTestId('talk-choice-check')).toHaveCount(1);
      await expect(page.getByTestId('my-bubble')).toHaveText(SCENE.turns[i]?.answer.line.en ?? '');
      await expect(page.getByTestId('mongle-line')).toHaveText(SCENE.turns[i]?.answer.reply.en ?? '');
      await waitNext(page, i);
    }

    // practice: 3 lines, no microphone
    await expect(page.locator('[data-dot="3"]')).toHaveAttribute('data-status', 'current');
    await expect(page.getByTestId('practice-line')).toContainText('Nice to meet you, too!');
    const doneBox = await page.getByTestId('practice-done').boundingBox();
    expect(doneBox?.height).toBeGreaterThanOrEqual(64);
    await practise(page, ['done', 'done', 'done']);

    await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '3');
    await expect(page.locator('[data-testid="talk-stars"] [data-filled="true"]')).toHaveCount(3);
    await expect(page.getByTestId('practiced-line')).toHaveCount(3);
    await expect(page.getByTestId('chip-known')).toHaveCount(4);
    for (const w of ['dog', 'sunny', 'apple', 'milk']) await expect(page.getByTestId('talk-words')).toContainText(w);
    await expect(page.getByTestId('talk-again')).toBeVisible();
    await expect(page.getByTestId('talk-home')).toBeVisible();
    for (const word of [/\d\s*원/, '결제', '가격', '잠금']) await expect(page.getByText(word)).toHaveCount(0);

    // saved once: scene, best stars, day; not a play (usage untouched, no day stat)
    const progress = await stored<{ stars: number; talks: Record<string, unknown>; days: Record<string, unknown> }>(page, progressKey);
    expect(progress?.stars).toBe(3);
    expect(progress?.talks).toEqual({ 'g3-hello': { best: 3, last: '2026-11-22' } });
    expect(progress?.days).toEqual({});
    expect(await stored(page, usageKey)).toBeNull();
    expect(api).toEqual([]);

    await page.getByTestId('talk-home').click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    await expect(page.getByTestId('home-star-count')).toHaveText('3');
    expect(problems).toEqual([]);
  });

  test('a different answer: gentle shake, lavender, "다시 해보자!"; second miss shows the answer with a bulb', async ({ page }) => {
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);

    const before = (await spoken(page)).length;
    await wrong(page, 0, 0);
    const first = choiceByText(page, SCENE.turns[0]?.wrong[0]?.line.en ?? '');
    await expect(first).toHaveAttribute('data-state', 'wrong');
    await expect(first).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('talk-hint')).toHaveText('다시 해보자!');
    await expect(page.getByTestId('talk-mascot')).toHaveAttribute('data-expression', 'cheer');
    await expect(page.getByTestId('talk-live')).toHaveText('다시 골라 봐요');
    // the question is replayed as a hint; nothing red, no X
    await expect.poll(async () => (await spoken(page)).slice(before).map((s) => s.text)).toContain(SCENE.turns[0]?.mongle.en);
    await waitForSettled(first);
    expect(await bodyHasRed(page)).toBe(false);
    await expect(page.getByText(/틀렸/)).toHaveCount(0);

    // second miss: reveal
    await wrong(page, 0, 1);
    await expect(talk(page)).toHaveAttribute('data-feedback', 'reveal');
    const right = choiceByText(page, SCENE.turns[0]?.answer.line.en ?? '');
    await expect(right).toHaveAttribute('data-state', 'reveal');
    await expect(page.getByTestId('talk-choice-hint')).toHaveCount(1);
    await expect(page.getByTestId('talk-choice-check')).toHaveCount(0);
    await expect(page.getByTestId('talk-hint')).toHaveText('이거야!');
    await expect(page.getByTestId('talk-live')).toHaveText('정답을 알려줬어요');
    await expect(page.locator('[data-dot="0"]')).toHaveAttribute('data-status', 'revealed');
    expect(await bodyHasRed(page)).toBe(false);
    await expect.poll(async () => (await spoken(page)).some((s) => s.text === SCENE.turns[0]?.answer.line.en && s.rate < 1)).toBe(true);

    // the talk goes on along the answer
    await choicesReady(page, 1);
    await wrong(page, 1, 0);
    await expect(talk(page)).toHaveAttribute('data-feedback', 'retry');
    await answer(page, 1);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'revealed');
    await waitNext(page, 1);
    await answer(page, 2);
    await expect(page.locator('[data-dot="2"]')).toHaveAttribute('data-status', 'correct');
    await waitNext(page, 2);

    // practice replays the revealed answer; one skipped = no practice star; 1/3 first try = no accuracy star
    await expect(page.getByTestId('practice-line')).toContainText(SCENE.turns[0]?.answer.line.en ?? '');
    await practise(page, ['done', 'skip', 'done']);
    await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '1');
    await expect(page.getByTestId('practiced-line')).toHaveCount(3);
  });

  test('"뜻" shows the Korean of every line on screen and hides it again', async ({ page }) => {
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await expect(page.getByText(SCENE.turns[0]?.mongle.ko ?? '')).toHaveCount(0);
    await page.getByTestId('meaning-toggle').click();
    await expect(page.getByTestId('meaning-toggle')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByText(SCENE.turns[0]?.mongle.ko ?? '')).toBeVisible();
    await expect(page.locator('.talk-choice-ko')).toHaveCount(3);
    await page.getByTestId('meaning-toggle').click();
    await expect(page.locator('.talk-choice-ko')).toHaveCount(0);
  });

  test('quit asks first; "그만하기" goes home and saves nothing', async ({ page }) => {
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await page.getByRole('button', { name: '나가기' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await expect(page.getByText('지금 나가면 이 대화는 저장되지 않아요')).toBeVisible();
    await page.getByRole('button', { name: '계속하기' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await answer(page, 0);
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page.getByTestId('home-screen')).toBeVisible();
    expect(await stored(page, progressKey)).toBeNull();
  });

  test('a11y and layout: intro, turn, practice and result (axe, 56px, no sideways scroll)', async ({ page }) => {
    await openTalk(page);
    await waitForSettled(page.getByTestId('talk-start'));
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await waitForSettled(page.getByTestId('mongle-bubble'));
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    const bubble = await page.getByTestId('mongle-bubble').boundingBox();
    expect(bubble?.height).toBeGreaterThanOrEqual(56);
    for (const box of await page.getByTestId('talk-choice').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height))) {
      expect(box).toBeGreaterThanOrEqual(64);
    }
    for (let i = 0; i < 3; i++) {
      if (i > 0) await choicesReady(page, i);
      await answer(page, i);
      await waitNext(page, i);
    }
    await waitForSettled(page.getByTestId('practice-line'));
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await practise(page, ['skip', 'skip', 'skip']);
    await page.getByTestId('talk-result').click(); // tap = final state at once
    await waitForSettled(page.getByTestId('talk-again'));
    await waitForSettled(page.getByTestId('talk-words'));
    await expectNoSeriousA11yViolations(page);
    await expectNoHorizontalScroll(page);
  });

  test('result: last word chip row clears the fixed button bar by at least 16px', async ({ page }, testInfo) => {
    const m = await resultScrolledToEnd(page, process.env.TALK_GAP_SHOTS ? `${process.env.TALK_GAP_SHOTS}/result-end-3-4-${testInfo.project.name}.png` : undefined);
    expect(m.barTop - m.chipsBottom).toBeGreaterThanOrEqual(16);
  });

  test('tablet/phone: content column at most 560px and centred', async ({ page }) => {
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    const { width, left, vw } = await talk(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { width: r.width, left: r.left, vw: document.documentElement.clientWidth };
    });
    expect(width).toBeLessThanOrEqual(560);
    expect(Math.abs(left - (vw - width) / 2)).toBeLessThanOrEqual(1);
  });
});

test.describe('1~2학년', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
  });

  test('no Korean lines on screen, English title, icon-only listen buttons', async ({ page }) => {
    await page.goto('/home');
    await expect(page.getByTestId('talk-entry')).toContainText('몽글이랑!');
    await expect(page.getByTestId('talk-entry')).not.toContainText('영어 대화 3분');
    await openTalk(page);
    await expect(page.getByTestId('talk-title')).toHaveText('Nice to meet you');
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await expect(page.getByTestId('meaning-toggle')).toHaveCount(0);
    await expect(page.getByTestId('listen-again')).toHaveText('');
    await expect(page.getByTestId('listen-slow')).toHaveText('');
    await waitForSettled(page.getByTestId('listen-again'));
    for (const id of ['listen-again', 'listen-slow']) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box?.width ?? 0, `${id} width`).toBeGreaterThanOrEqual(56);
      expect(box?.height ?? 0, `${id} height`).toBeGreaterThanOrEqual(56);
    }
    // every choice of one screen has the same text size (no per-line shrinking)
    await waitForSettled(page.getByTestId('talk-choice').first());
    const sizes = await page.locator('.talk-choice-en').evaluateAll((els) => els.map((e) => getComputedStyle(e).fontSize));
    expect(new Set(sizes).size, `choice font sizes ${sizes.join(',')}`).toBe(1);
    for (const ko of KO_LINES) await expect(page.getByText(ko)).toHaveCount(0);
    await wrong(page, 0, 0);
    await expect(page.getByTestId('talk-hint')).toHaveText('다시!');
    await answer(page, 0);
    await expect(page.getByTestId('my-bubble')).toBeVisible();
    for (const ko of KO_LINES) await expect(page.getByText(ko)).toHaveCount(0);
    await expectTouchTargets(page);
  });

  test('result: last word chip row clears the fixed button bar by at least 16px', async ({ page }, testInfo) => {
    const m = await resultScrolledToEnd(page, process.env.TALK_GAP_SHOTS ? `${process.env.TALK_GAP_SHOTS}/result-end-1-2-${testInfo.project.name}.png` : undefined);
    expect(m.barTop - m.chipsBottom).toBeGreaterThanOrEqual(16);
  });

  test('choices are at least 72px tall (--talk-choice-h) and keep the scene data count', async ({ page }) => {
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await expect(page.getByTestId('talk-choice')).toHaveCount((SCENE.turns[0]?.wrong.length ?? 0) + 1);
    const heights = await page.getByTestId('talk-choice').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
    for (const h of heights) expect(h).toBeGreaterThanOrEqual(72);
    // emoji on a choice would be 48px for this band (token rule); the shipped scene has none
    for (const size of await page.locator('.talk-choice-emoji').evaluateAll((els) => els.map((e) => parseFloat(getComputedStyle(e).fontSize)))) {
      expect(size).toBe(48);
    }
  });
});

test.describe('5~6학년', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('5-6') });
  });

  test('Korean via "뜻", "한 번 더!" bubble, its own quit note', async ({ page }) => {
    await openTalk(page);
    await expect(page.getByTestId('talk-title')).toContainText('Nice to meet you');
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await wrong(page, 0, 0);
    await expect(page.getByTestId('talk-hint')).toHaveText('한 번 더!');
    await page.getByRole('button', { name: '나가기' }).click();
    await expect(page.getByText('지금 나가면 이 대화 기록이 사라져요')).toBeVisible();
  });
});

test.describe('reading mode', () => {
  test('no speechSynthesis: choices at once and Korean turns on by itself (3~6학년)', async ({ page }) => {
    await fakeSpeech(page, 'missing');
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await expect(talk(page)).toHaveAttribute('data-reading', 'true');
    await expect(page.getByText(SCENE.turns[0]?.mongle.ko ?? '')).toBeVisible();
    await answer(page, 0);
    await waitNext(page, 0);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });
  test('states still read by colour and icon; no shake or beat animation', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await openTalk(page);
    await page.getByTestId('talk-start').click();
    await choicesReady(page, 0);
    await wrong(page, 0, 0);
    const first = choiceByText(page, SCENE.turns[0]?.wrong[0]?.line.en ?? '');
    await expect(first).toHaveAttribute('data-state', 'wrong');
    // no shake (a script animation); the 1ms colour transition of reduced motion is allowed
    expect(await first.evaluate((el) => el.getAnimations().filter((a) => !(a instanceof CSSTransition)).length)).toBe(0);
    expect(await page.locator('.talk-mascot-beat').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    await answer(page, 0);
    await expect(page.getByTestId('talk-choice-check')).toHaveCount(1);
    await expect(page.getByTestId('confetti')).toHaveCount(0);
  });
});

import { readdirSync } from 'node:fs';
import { expect, instrumentAudio, oscillatorCount, test, waitForEntrance, setFixedTime } from './fixtures';
import {
  NOON,
  PROFILE_KEY,
  answerCard,
  currentWord,
  fakeSpeech,
  listen,
  playRound,
  profileJson,
  progressKey,
  seed,
  spoken,
  startRound,
  stored,
  tapToday,
  trackApi,
  usageKey,
  waitForSettled,
  wrongCard,
  finishPinSetup,
} from './game';
import {
  expectNoHorizontalScroll,
  expectNoSeriousA11yViolations,
  expectTouchTargets,
  visibleTextOutsideButtons,
  settled,
} from './helpers';

/** First game flow on the production build (first-game-flow.md B·C·D·E·F, first-game-screens.md). */

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

/** Every pack in the app (the home lists them all; with limits on only the own band's free pack is open). */
const PACK_IDS = readdirSync(new URL('../src/data/packs/', import.meta.url)).filter((f) => f.endsWith('.json'));

test.describe('main flow', () => {
  test('setup → home → one round → stars on home, saved once, no /api calls', async ({ page }) => {
    const api = trackApi(page);
    await page.goto('/');
    await page.getByLabel('별명').fill('콩이');
    await page.getByRole('radio', { name: '2학년' }).click();
    await page.getByRole('button', { name: '시작하기!' }).click();
    await finishPinSetup(page);
    await expect(page.getByTestId('home-screen')).toBeVisible();

    // B1·B2·B3: today button, 3 left, star card at 0, own free pack open, others locked
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 3판 남았어요');
    await expect(page.getByTestId('home-star-count')).toHaveText('0');
    await expect(page.locator('[data-testid="pack-card"][data-locked="false"]')).toHaveCount(1);
    await expect(page.locator('[data-testid="pack-card"][data-locked="true"]')).toHaveCount(PACK_IDS.length - 1);
    await expect(page.getByTestId('home-sky')).toBeVisible();

    // B4: today's round = the grade's free pack
    await tapToday(page);
    await expect(page).toHaveURL(/\/play\/listen\/g2-food$/);
    await startRound(page);

    // C1·C2: 8 dots (2학년), 4 distinct pictures, neutral names (C10)
    await expect(page.locator('[data-dot]')).toHaveCount(8);
    await expect(page.getByTestId('choice')).toHaveCount(4);
    expect(await page.getByTestId('choice').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))).toEqual([
      '그림 1',
      '그림 2',
      '그림 3',
      '그림 4',
    ]);
    const emojis = await page.getByTestId('choice').allInnerTexts();
    expect(new Set(emojis).size).toBe(4);
    // C3: spoken once on start
    expect(await spoken(page)).toHaveLength(1);

    await playRound(page, Array.from({ length: 8 }, () => 'right' as const));

    // E1: score biggest, stars match 4-2 table
    await expect(page.getByTestId('result-score')).toContainText('8 / 8');
    await expect(page.getByTestId('result-screen')).toHaveAttribute('data-stars', '3');
    await expect(page.getByTestId('review-words')).toHaveCount(0);
    await expect(page.getByTestId('chip-known')).toHaveCount(8);
    for (const word of [/\d\s*원/, '결제', '할인', '가격']) await expect(page.getByText(word)).toHaveCount(0);

    // E4: saved once on finish
    const usageKeyName = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith('hanpan:v1:usage:')));
    expect(usageKeyName).toBeTruthy();
    const progressName = usageKeyName?.replace('usage', 'progress') ?? '';
    expect(await stored(page, usageKeyName ?? '')).toEqual({ v: 1, day: '2026-11-22', plays: 1 });
    expect(await stored(page, progressName)).toMatchObject({ v: 1, stars: 3, lastPackId: 'g2-food' });

    // reload on the result URL: a new round starts, nothing is recorded twice
    await page.reload();
    await expect(page.getByTestId('start-round')).toBeVisible();
    expect(await stored(page, usageKeyName ?? '')).toEqual({ v: 1, day: '2026-11-22', plays: 1 });
    expect(await stored(page, progressName)).toMatchObject({ stars: 3 });

    await page.goto('/home');
    await expect(page.getByTestId('home-star-count')).toHaveText('3');
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 2판 남았어요');
    expect(api).toEqual([]);
  });
});

test.describe('in a round (seeded profile)', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
  });

  test('C3: speaker and 천천히 replay the word; touch targets are 56px+', async ({ page }) => {
    await page.goto('/play/listen/g1-animals');
    await startRound(page);
    const speaker = page.getByTestId('speaker-button');
    const slow = page.getByRole('button', { name: '천천히 듣기' });
    // a replay while the word is still playing waits CANCEL_GAP_MS after cancel() (Chrome Android drop bug),
    // and a newer tap inside that gap replaces it: wait for each replay before the next tap
    await speaker.click();
    await expect.poll(async () => (await spoken(page)).length).toBe(2);
    await slow.click();
    await expect.poll(async () => (await spoken(page)).length).toBe(3);
    const said = await spoken(page);
    expect(new Set(said.map((s) => s.text)).size).toBe(1);
    expect(said[2]?.rate ?? 1).toBeLessThan(said[1]?.rate ?? 0);
    for (const el of [speaker, slow, page.getByRole('button', { name: '나가기' }), page.getByTestId('mute-button')]) {
      const box = await el.boundingBox();
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);
    }
    await expectNoHorizontalScroll(page);
  });

  test('C4·C5·C6·E3: right, retry, reveal; stars and word lists follow first tries', async ({ page }) => {
    await page.goto('/play/listen/g1-animals');
    await startRound(page);

    // C5: wrong → sway + lavender, mascot bubble, no punishing words; the dimmed card ignores taps
    const first = await currentWord(page);
    const wrong = await wrongCard(page);
    await wrong.click();
    await expect(wrong).toHaveAttribute('data-state', 'wrong');
    await expect(wrong).toHaveAttribute('aria-disabled', 'true');
    await expect(page.getByTestId('listen-bubble')).toHaveText('다시!');
    for (const word of ['틀렸', '오답', '실패']) await expect(page.getByText(word)).toHaveCount(0);
    await waitForSettled(page.getByTestId('listen-bubble'));
    await waitForSettled(wrong);
    await expectNoSeriousA11yViolations(page);
    await wrong.click({ force: true }); // a dimmed card: the tap does nothing
    await expect(listen(page)).toHaveAttribute('data-phase', 'asking');
    await expect(page.locator('[data-state="wrong"]')).toHaveCount(1);

    // C4: right after a retry → check + mint, then the next question
    const right = await answerCard(page);
    await right.click();
    await expect(right).toHaveAttribute('data-state', 'correct');
    await expect(page.getByTestId('choice-check')).toBeVisible();
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 5000 });
    await expect(page.locator('[data-dot="0"]')).toHaveAttribute('data-status', 'correct');

    // C6: two wrong taps → the answer is highlighted (hint), spoken again, then next
    const second = await currentWord(page);
    const before = (await spoken(page)).length;
    await (await wrongCard(page)).click();
    await (await wrongCard(page)).click();
    await expect(page.getByTestId('choice-hint')).toBeVisible();
    await expect(page.locator('[data-state="reveal"]')).toHaveCount(1);
    await expect.poll(async () => (await spoken(page)).length).toBe(before + 1);
    await expect(page.locator('[data-dot="2"]')).toHaveAttribute('data-status', 'current', { timeout: 5000 });
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'revealed');

    await playRound(page, ['right', 'right', 'right', 'right'], 2);
    // 4 first tries of 6 → 2 stars
    await expect(page.getByTestId('result-screen')).toHaveAttribute('data-stars', '2');
    await expect(page.getByTestId('result-score')).toContainText('4 / 6');
    await expect(page.getByTestId('chip-review')).toHaveCount(2);
    await expect(page.getByTestId('review-words')).toContainText(first);
    await expect(page.getByTestId('review-words')).toContainText(second);
    await expect(page.getByTestId('chip-known')).toHaveCount(4);
    await waitForEntrance(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('C8: quit asks first; stay keeps the question, leave saves nothing', async ({ page }) => {
    await page.goto('/play/listen/g1-animals');
    await startRound(page);
    await (await answerCard(page)).click();
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 5000 });
    await page.getByRole('button', { name: '나가기' }).click();
    const dialog = page.getByRole('dialog', { name: '그만할까요?' });
    await expect(dialog).toBeVisible();
    await waitForSettled(dialog);
    await expect(page.getByRole('button', { name: '계속하기' })).toBeFocused();
    // the scrim covers the corner mute button too
    const mute = await page.getByTestId('mute-button').boundingBox();
    if (!mute) throw new Error('no mute button');
    const onTop = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="mute-button"]') !== null,
      { x: mute.x + mute.width / 2, y: mute.y + mute.height / 2 },
    );
    expect(onTop).toBe(false);
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: '계속하기' }).click();
    await expect(dialog).toHaveCount(0);
    await expect(listen(page)).toHaveAttribute('data-phase', 'asking');
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current');

    await page.getByRole('button', { name: '나가기' }).click();
    await expect(page.getByRole('button', { name: '계속하기' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current');

    await page.getByRole('button', { name: '나가기' }).click();
    await waitForSettled(dialog);
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page).toHaveURL(/\/home$/);
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 3판 남았어요');
    await expect(page.getByTestId('home-star-count')).toHaveText('0');
    expect(await stored(page, usageKey)).toBeNull();
    expect(await stored(page, progressKey)).toBeNull();
  });

  test('B3: a locked pack does not start; only a bubble and the free pack button, no price', async ({ page }) => {
    // The panel closes itself after PANEL_MS (4000ms). Hold that timer so axe and the measuring cannot race it.
    await page.addInitScript(() => {
      const real = window.setTimeout.bind(window);
      window.setTimeout = ((fn: TimerHandler, ms?: number, ...args: unknown[]) => real(fn, ms === 4000 ? 120_000 : ms, ...args)) as typeof window.setTimeout;
    });
    await page.goto('/home');
    await waitForEntrance(page);
    await page.locator('[data-testid="pack-card"][data-locked="true"]').first().click();
    const panel = page.getByTestId('locked-panel');
    await expect(panel).toContainText('이건 어른과 함께!');
    await expect(page).toHaveURL(/\/home$/);
    await expect(panel.locator('input')).toHaveCount(0);
    for (const word of [/\d\s*원/, '결제', '가격']) await expect(panel.getByText(word)).toHaveCount(0);
    await waitForSettled(panel);
    // 1-6a: 16px sides, max 528px, centred
    const box = await panel.boundingBox();
    const vw = page.viewportSize()?.width ?? 0;
    if (!box) throw new Error('no panel');
    expect(box.width).toBeCloseTo(Math.min(528, vw - 32), 0);
    expect(box.x).toBeCloseTo((vw - box.width) / 2, 0);
    await expectNoSeriousA11yViolations(page);
    await panel.getByRole('button', { name: '해보기' }).click();
    await expect(page).toHaveURL(/\/play\/listen\/g1-animals$/);

    // a locked pack URL sends the child home
    await page.goto('/play/listen/g3-school');
    await expect(page).toHaveURL(/\/home$/);
  });
});

const HANGUL = /[\uac00-\ud7a3]/;

test.describe('grade differences and touch targets (C1, C2, D1, G3, G4)', () => {
  for (const [grade, pack, dots, choices] of [
    [4, 'g4-town', 10, 4],
    [6, 'g6-nature', 12, 5],
  ] as const) {
    test(`C1·C2: ${grade} plays ${dots} questions with ${choices} pictures`, async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson(grade) });
      await page.goto(`/play/listen/${pack}`);
      await startRound(page);
      await expect(page.locator('[data-dot]')).toHaveCount(dots);
      await expect(page.getByTestId('choice')).toHaveCount(choices);
      expect(new Set(await page.getByTestId('choice').allInnerTexts()).size).toBe(choices);
      await expectTouchTargets(page);
      if (grade === 6) {
        // G3: the 5~6 mascot is small (about 64px)
        const box = await page.getByTestId('listen-mascot').boundingBox();
        expect(box?.width ?? 0).toBeGreaterThanOrEqual(48);
        expect(box?.width ?? 0).toBeLessThanOrEqual(72);
      }
    });
  }

  test('G3: the 1~2 game shows no Korean outside button labels (question and after a right answer)', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
    await page.goto('/play/listen/g1-animals');
    await startRound(page);
    await waitForSettled(page.getByTestId('choice').first());
    const asking = await visibleTextOutsideButtons(page, '[data-testid="listen-screen"]');
    expect(asking.filter((t) => HANGUL.test(t))).toEqual([]);
    await (await answerCard(page)).click();
    await expect(page.getByTestId('choice-check')).toBeVisible();
    await expect(page.locator('.word-slot-word')).toHaveCount(1);
    const afterRight = await visibleTextOutsideButtons(page, '[data-testid="listen-screen"]');
    expect(afterRight.filter((t) => HANGUL.test(t))).toEqual([]);
    expect(afterRight.length).toBeGreaterThan(0); // the English word is shown
    await expectTouchTargets(page);
  });

  test('D1·G4: home, result and limit keep the mute button and 56px touch targets', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson(1),
      [usageKey]: JSON.stringify({ v: 1, day: '2026-11-22', plays: 2 }),
    });
    const muteOk = async () => {
      const mute = page.getByTestId('mute-button');
      await expect(mute).toBeVisible();
      const box = await mute.boundingBox();
      expect(box?.width ?? 0).toBeGreaterThanOrEqual(56);
      expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    };
    await page.goto('/home');
    await waitForEntrance(page);
    await muteOk();
    await expectTouchTargets(page);

    await tapToday(page);
    await startRound(page);
    await expectTouchTargets(page);
    await playRound(page, Array.from({ length: 6 }, () => 'right' as const));
    await waitForSettled(page.locator('.result-bar'));
    await muteOk();
    await expectTouchTargets(page);

    await page.getByRole('button', { name: '홈으로' }).click();
    await tapToday(page);
    await expect(page.getByTestId('limit-screen')).toBeVisible();
    await waitForEntrance(page);
    await muteOk();
    await expectTouchTargets(page);
  });

  test('G4: setup screen touch targets', async ({ page }) => {
    await page.goto('/');
    await waitForEntrance(page);
    await expectTouchTargets(page);
  });
});

test.describe('home layout', () => {
  test('the locked panel can cover the last card; once closed the card is back and tappable', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
    await page.goto('/home');
    await waitForEntrance(page);
    const locked = page.locator('[data-testid="pack-card"][data-locked="true"]');
    const last = locked.last();
    await locked.first().click();
    const panel = page.getByTestId('locked-panel');
    await expect(panel).toBeVisible();
    await waitForSettled(panel);

    // close by tapping outside, then the last card must be the element under its own centre
    await page.getByRole('heading', { name: '단어팩' }).click();
    await expect(panel).toHaveCount(0);
    await last.scrollIntoViewIfNeeded();
    await expect(last).toBeVisible();
    const box = await last.boundingBox();
    if (!box) throw new Error('no card');
    const hit = await page.evaluate(
      ({ x, y }) => document.elementFromPoint(x, y)?.closest('[data-testid="pack-card"]') !== null,
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(hit).toBe(true);
    await last.click();
    await expect(panel).toBeVisible();
    await expect(page).toHaveURL(/\/home$/);
  });

  for (const [grade, height] of [
    ['1-2', 128],
    ['3-4', 112],
    ['5-6', 96],
  ] as const) {
    test(`star card is ${height}px high for ${grade}`, async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson(grade) });
      await page.goto('/home');
      await waitForEntrance(page);
      const box = await page.locator('.home-stars').boundingBox();
      expect(box?.height).toBeCloseTo(height, 0);
    });
  }
});

test.describe('daily limit (F1–F5)', () => {
  test('F1·F2: the 3rd finished round says goodbye instead of 한 번 더', async ({ page }) => {
    // Three full rounds, the first one perfect: its celebration and box dialog add about 3 seconds (T112).
    test.setTimeout(60_000);
    await seed(page, {
      [PROFILE_KEY]: profileJson(1),
      [usageKey]: JSON.stringify({ v: 1, day: '2026-11-22', plays: 1 }),
    });
    await page.goto('/home');
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 2판 남았어요');
    await tapToday(page);
    await startRound(page);
    await playRound(page, Array.from({ length: 6 }, () => 'right' as const));
    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 1판 남았어요');

    await tapToday(page);
    await startRound(page);
    await playRound(page, [...Array.from({ length: 5 }, () => 'right' as const), 'reveal']);
    await expect(page.getByTestId('result-done')).toHaveText('오늘 3판 완료! 내일 또 만나요');
    await expect(page.getByRole('button', { name: /한 번 더/ })).toHaveCount(0);
    await page.getByRole('button', { name: '홈으로' }).click();
    await expect(page.getByTestId('plays-left')).toHaveText('내일 또 만나요');
  });

  test('F3·F5: after 3 rounds the 4th start shows the limit screen, until KST midnight', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      [usageKey]: JSON.stringify({ v: 1, day: '2026-11-22', plays: 3 }),
    });
    await setFixedTime(page, new Date('2026-11-22T14:59:59Z')); // 23:59:59 KST
    await page.goto('/home');
    await expect(page.getByTestId('plays-left')).toHaveText('내일 또 만나요');
    await tapToday(page);
    const limit = page.getByTestId('limit-screen');
    await expect(limit).toBeVisible();
    await expect(limit).toContainText('오늘은 여기까지!');
    await expect(limit).toContainText('내일 또 만나요');
    await expect(page.getByTestId('start-round')).toHaveCount(0);
    for (const word of [/\d\s*원/, '결제', '가격', '부모님께']) await expect(limit.getByText(word)).toHaveCount(0);
    // 4-2: only the screen's three z, the sleep mascot's own z are hidden here
    expect(
      await limit.evaluate((el) =>
        [...el.querySelectorAll('.limit-z span, svg text')].filter((z) => getComputedStyle(z).display !== 'none').length,
      ),
    ).toBe(3);
    await expect(page.getByTestId('mute-button')).toBeVisible();
    await waitForEntrance(page);
    await settled(limit.locator('.btn').last()); // the home button fades in after the mascot
    await expectNoSeriousA11yViolations(page);

    await setFixedTime(page, new Date('2026-11-22T15:00:00Z')); // 00:00:00 KST
    await limit.getByRole('button', { name: '홈으로' }).click();
    await page.reload();
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 3판 남았어요');
    await tapToday(page);
    await expect(page.getByTestId('start-round')).toBeVisible();
  });

  test('F4: a quit round is not counted', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('5-6'),
      [usageKey]: JSON.stringify({ v: 1, day: '2026-11-22', plays: 2 }),
    });
    await page.goto('/play/listen/g6-nature');
    await startRound(page);
    await expect(page.locator('[data-dot]')).toHaveCount(12);
    await expect(page.getByTestId('choice')).toHaveCount(5);
    await page.getByRole('button', { name: '나가기' }).click();
    await page.getByRole('button', { name: '그만하기' }).click();
    await expect(page.getByTestId('plays-left')).toHaveText('오늘 1판 남았어요');
  });
});

test.describe('sound', () => {
  test('C9: without speechSynthesis the word is shown, the notice appears once, and the round finishes', async ({ page }) => {
    await fakeSpeech(page, 'missing');
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/play/listen/g4-town');
    await startRound(page);
    await expect(listen(page)).toHaveAttribute('data-reading', 'true');
    await expect(page.getByTestId('word-slot')).not.toHaveText('');
    await expect(page.getByTestId('listen-bubble')).toContainText('소리가 안 나요. 글자를 보고 골라요');
    await expect(page.getByTestId('listen-bubble-hint')).toHaveText('Chrome이나 삼성 인터넷에서 열면 소리가 나요');
    await waitForSettled(page.getByTestId('listen-bubble'));
    await expectNoSeriousA11yViolations(page);
    await playRound(page, Array.from({ length: 10 }, () => 'right' as const));
    await expect(page.getByTestId('result-score')).toContainText('10 / 10');
  });

  test('C10: empty voice list and no speech events (Brave, Galaxy Fold4): reading mode, browser hint, round finishes', async ({
    page,
  }) => {
    await fakeSpeech(page, 'silent');
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
    await page.goto('/play/listen/g1-animals');
    await startRound(page);
    expect(await spoken(page)).toHaveLength(0); // still waiting for a voice list
    // 1s voice wait + 3s for a start event that never comes
    await expect(listen(page)).toHaveAttribute('data-reading', 'true', { timeout: 8000 });
    expect(await spoken(page)).toHaveLength(1); // one lang-only attempt was made
    await expect(page.getByTestId('word-slot')).not.toHaveText('');
    await expect(page.getByTestId('listen-bubble')).toContainText('글자를 보고 골라요');
    await expect(page.getByTestId('listen-bubble-hint')).toHaveText('Chrome, 삼성 인터넷은 소리가 나요');
    await waitForSettled(page.getByTestId('listen-bubble'));
    await expectNoSeriousA11yViolations(page);
    // keyboard: the notice is a button, Enter closes it at once (well before its 7s)
    await page.getByTestId('listen-bubble').focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('listen-bubble')).toHaveCount(0);
    await playRound(page, Array.from({ length: 6 }, () => 'right' as const));
    await expect(page.getByTestId('result-score')).toContainText('6 / 6');
    expect(await spoken(page)).toHaveLength(1); // proved silent once: later words do not retry
  });

  test('C11: phone TTS without English: reading mode at once with the settings hint, round finishes', async ({ page }) => {
    await fakeSpeech(page, 'no-english');
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/play/listen/g4-town');
    await startRound(page);
    await expect(listen(page)).toHaveAttribute('data-reading', 'true');
    expect(await spoken(page)).toHaveLength(0);
    await expect(page.getByTestId('listen-bubble-hint')).toHaveText(
      '설정 > 텍스트 음성 변환에 영어를 설치하면 소리가 나요',
    );
    await waitForSettled(page.getByTestId('listen-bubble'));
    await expectNoSeriousA11yViolations(page);
    // the whole bubble is a 56px+ tap target and a tap closes it at once
    const box = await page.getByTestId('listen-bubble').boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(56);
    await page.getByTestId('listen-bubble').click();
    await expect(page.getByTestId('listen-bubble')).toHaveCount(0, { timeout: 1000 });
    await playRound(page, Array.from({ length: 10 }, () => 'right' as const));
    await expect(page.getByTestId('result-score')).toContainText('10 / 10');
  });

  test('/check-sound: voice list, engine events and the game verdict; no child data; axe clean', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/check-sound');
    await expect(page.getByTestId('sound-check')).toBeVisible();
    await expect(page.getByTestId('check-supported')).toHaveText('있음');
    await expect(page.getByTestId('check-voice-count')).toHaveText('1개');
    // device facts: window, visual viewport, pixel ratio, physical screen, orientation
    await expect(page.getByTestId('check-screen')).toContainText(/창 \d+×\d+ · 보이는 영역 \d+×\d+ · 배율 [\d.]+ · 화면 \d+×\d+ · (세로|가로)/);
    await expect(page.getByTestId('check-english-voices')).toContainText('Fake');
    await page.getByTestId('check-speak-voice').click();
    await expect(page.getByTestId('check-log')).toContainText('start');
    await expect(page.getByTestId('check-log')).toContainText('end');
    await page.getByTestId('check-speak-app').click();
    await expect(page.getByTestId('check-log')).toContainText('게임 판정 (spoken)');
    await expect(page.locator('body')).not.toContainText('콩이');
    // T117: tap-to-start latency for word / talk line / first clause, newest 3 kept
    for (const key of ['word', 'line', 'clause']) {
      await page.getByTestId(`check-latency-${key}`).click();
      await expect(page.getByTestId(`check-latency-${key}-ms`)).toHaveText(/^\d+ms$/);
    }
    await page.getByTestId('check-latency-word').click();
    await expect(page.getByTestId('check-latency-word-history')).toContainText(/최근 3번: \d+ms · \d+ms/);
    await waitForSettled(page.getByTestId('sound-check'));
    await expectNoSeriousA11yViolations(page);
  });

  test('/check-sound on a silent browser: empty list verdict and the game verdict "blocked"', async ({ page }) => {
    await fakeSpeech(page, 'silent');
    await page.goto('/check-sound');
    await expect(page.getByTestId('check-voice-count')).toHaveText('0개');
    await expect(page.getByTestId('check-verdict')).toContainText('음성 목록이 비어 있어요');
    await page.getByTestId('check-speak-app').click();
    await expect(page.getByTestId('check-log')).toContainText('게임 판정 (blocked)', { timeout: 8000 });
  });

  test('D2: mute silences effect sounds only; words are still spoken and mute survives a reload', async ({ page }) => {
    await instrumentAudio(page);
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
    await page.goto('/play/listen/g1-animals');
    await page.getByTestId('mute-button').click();
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
    await page.reload();
    await expect(page.getByTestId('mute-button')).toHaveAttribute('aria-pressed', 'true');
    await startRound(page);
    await (await wrongCard(page)).click();
    await (await answerCard(page)).click();
    expect(await oscillatorCount(page)).toBe(0);
    expect((await spoken(page)).length).toBeGreaterThanOrEqual(1);
  });
});

test.describe('desktop PC (1280×800)', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('C12: Korean Windows PC: failing Google US voice -> next English voice speaks; no reading mode; never Heami', async ({
    page,
  }) => {
    await fakeSpeech(page, 'korean-pc');
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
    await page.goto('/home');
    await tapToday(page);
    await startRound(page);
    await expect.poll(async () => (await spoken(page)).map((s) => s.voice)).toEqual([
      'Google US English',
      'Google UK English Female',
    ]);
    await expect(listen(page)).toHaveAttribute('data-reading', 'false');
    await expect(page.getByTestId('listen-bubble')).toHaveCount(0);
    await playRound(page, Array.from({ length: 6 }, () => 'right' as const));
    await expect(page.getByTestId('result-score')).toContainText('6 / 6');
    const voices = (await spoken(page)).map((s) => s.voice);
    expect(voices).not.toContain(null);
    expect(voices).not.toContain('Microsoft Heami - Korean (Korean)');
    // the failed voice is not tried again for later words
    expect(voices.filter((v) => v === 'Google US English')).toHaveLength(1);
    // the result screen fades its buttons in: axe reads colours mid-fade otherwise
    await waitForSettled(page.getByTestId('result-screen'));
    await expectNoSeriousA11yViolations(page);
  });

  test('C13: Brave desktop: listed English voices never start -> two voices tried, then reading mode with the PC hint', async ({
    page,
  }) => {
    await fakeSpeech(page, 'brave-pc');
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/play/listen/g4-town');
    await startRound(page);
    // two English voices x 3s start window
    await expect(listen(page)).toHaveAttribute('data-reading', 'true', { timeout: 10_000 });
    expect((await spoken(page)).map((s) => s.voice)).toEqual(['Google US English', 'Google UK English Female']);
    await expect(page.getByTestId('listen-bubble-hint')).toHaveText('Chrome이나 Edge에서 열면 소리가 나요');
    await waitForSettled(page.getByTestId('listen-bubble'));
    await expectNoSeriousA11yViolations(page);
    await playRound(page, Array.from({ length: 10 }, () => 'right' as const));
    await expect(page.getByTestId('result-score')).toContainText('10 / 10');
    // both voices are remembered as failed: later words never wait again or use the Korean voice
    const voices = (await spoken(page)).map((s) => s.voice);
    expect(voices).toEqual(['Google US English', 'Google UK English Female']);
  });

  test('/check-sound on that PC logs each voice used and explains lang-only', async ({ page }) => {
    await fakeSpeech(page, 'korean-pc');
    await page.goto('/check-sound');
    await expect(page.getByTestId('check-lang-note')).toContainText('한국어식 발음');
    await expect(page.getByTestId('check-env')).toHaveText('PC');
    await page.getByTestId('check-speak-lang').click();
    await expect(page.getByTestId('check-log')).toContainText('기본 음성 Microsoft Heami - Korean (Korean) / ko-KR / 기기 안');
    await page.getByTestId('check-speak-app').click();
    await expect(page.getByTestId('check-log')).toContainText('게임 speak (Google UK English Female / en-GB / 원격)');
    await expect(page.getByTestId('check-log')).toContainText('게임 판정 (spoken)');
    await waitForSettled(page.getByTestId('sound-check'));
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('reduced motion', () => {
  test.use({ reducedMotion: 'reduce' });

  test('D3: no flying stars, confetti or shake; borders and marks still tell the result', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.goto('/play/listen/g4-town');
    await startRound(page);
    const wrong = await wrongCard(page);
    await wrong.click();
    await expect(wrong).toHaveAttribute('data-state', 'wrong');
    expect(await wrong.evaluate((el) => el.getAnimations().length)).toBe(0);
    const right = await answerCard(page);
    await right.click();
    await expect(page.getByTestId('choice-check')).toBeVisible();
    await expect(page.getByTestId('flying-star')).toHaveCount(0);
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'current', { timeout: 5000 });
    await playRound(page, Array.from({ length: 9 }, () => 'right' as const), 1);
    await expect(page.getByTestId('confetti')).toHaveCount(0);
    await expect(page.getByTestId('result-stars')).toBeVisible();
  });
});

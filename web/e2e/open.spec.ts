import { readdirSync } from 'node:fs';
import { expect, test, waitForEntrance, setFixedTime } from './fixtures';
import {
  NOON,
  PROFILE_KEY,
  fakeSpeech,
  playRound,
  profileJson,
  progressKey,
  seed,
  startRound,
  tapToday,
  stored,
  usageKey,
} from './game';
import { answer, choicesReady, expectFits, loadScene, noMicrophone, practise, talk, waitNext, wrong } from './talk';

const PACK_COUNT = readdirSync(new URL('../src/data/packs/', import.meta.url)).filter((f) => f.endsWith('.json')).length;

/**
 * Access limits OFF (T94, test period): production build made with VITE_ACCESS_LIMITS=off, served on its own port.
 * The limits-ON behaviour stays covered by game.spec.ts (built with VITE_ACCESS_LIMITS=on).
 */
test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

test.describe('access limits off', () => {
  test('home: every pack is open, no lock, no plays-left text', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.locator('[data-testid="pack-card"][data-locked="false"]')).toHaveCount(PACK_COUNT);
    await expect(page.locator('[data-testid="pack-card"][data-locked="true"]')).toHaveCount(0);
    await expect(page.getByTestId('plays-left')).toHaveCount(0);
    await expect(page.getByTestId('locked-panel')).toHaveCount(0);
  });

  test('a previously locked pack can be opened by tap and by URL', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
    await page.goto('/home');
    await waitForEntrance(page);
    await page.getByTestId('pack-card').filter({ hasText: '동물 친구' }).click(); // g1-animals, locked with limits on
    await expect(page).toHaveURL(/\/play\/listen\/g1-animals$/);
    await expect(page.getByTestId('start-round')).toBeVisible();
    await page.goto('/play/listen/g6-nature');
    await expect(page).toHaveURL(/\/play\/listen\/g6-nature$/);
    await expect(page.getByTestId('start-round')).toBeVisible();
  });

  test('the 4th round of the day starts, and the result never says last of today', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson('3-4'),
      [usageKey]: JSON.stringify({ v: 1, day: '2026-11-22', plays: 3 }),
    });
    await page.goto('/home');
    await tapToday(page);
    await expect(page.getByTestId('limit-screen')).toHaveCount(0);
    await startRound(page);
    await playRound(page, Array.from({ length: 10 }, () => 'right' as const));
    await expect(page.getByTestId('result-done')).toHaveCount(0);
    await expect(page.getByRole('button', { name: /한 번 더/ })).toBeVisible();
  });
});

test.describe('home conversation card picks the next scene of the grade (own grade first, then the years below in the same group)', () => {
  const G4 = ['g4-shop', 'g4-library', 'g4-hospital', 'g4-restaurant', 'g4-sports', 'g4-street', 'g4-hotel'];
  const G3 = ['g3-hello', 'g3-weather', 'g3-classroom', 'g3-birthday', 'g3-picnic', 'g3-snow', 'g3-art'];
  const progressWith = (talks: Record<string, { best: number; last: string }>) =>
    JSON.stringify({ v: 1, stars: 3, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, talks });

  test('4학년: own scene first; once done, the 3학년 scenes follow; (all done) the one done longest ago', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(4) });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.getByTestId('talk-entry')).toContainText('몽글이네 과일 가게');
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g4-shop$/);
  });

  test('4학년 with the own scenes done: the next scene is a 3학년 one', async ({ page }) => {
    const done = { best: 3, last: '2026-11-21' };
    await seed(page, {
      [PROFILE_KEY]: profileJson(4),
      [progressKey]: progressWith(Object.fromEntries(G4.map((id) => [id, done]))),
    });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.getByTestId('talk-entry')).toContainText('몽글이와 처음 만나 인사하기');
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g3-hello$/);
  });

  test('3학년 never gets the 4학년 scene: after g3-hello comes g3-weather', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(3), [progressKey]: progressWith({ 'g3-hello': { best: 3, last: '2026-11-21' } }) });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.getByTestId('talk-entry')).toContainText('비 온 뒤 무지개');
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g3-weather$/);
    await expect(page.getByTestId('talk-title')).toContainText('비 온 뒤 무지개');
  });

  test('all 14 scenes of 4학년 done: the oldest one again', async ({ page }) => {
    await seed(page, {
      [PROFILE_KEY]: profileJson(4),
      [progressKey]: progressWith({
        ...Object.fromEntries([...G4, ...G3].map((id) => [id, { best: 3, last: '2026-11-21' }])),
        'g3-weather': { best: 3, last: '2026-11-19' },
        'g4-shop': { best: 2, last: '2026-11-20' },
      }),
    });
    await page.goto('/home');
    await waitForEntrance(page);
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g3-weather$/);
  });

  test('1학년 sees the grade 1 scene, 2학년 starts with the grade 2 scene (English title only)', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(1) });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.getByTestId('talk-entry')).toContainText('Say Hi to Mongle');
    await expect(page.getByTestId('talk-entry')).not.toContainText('몽글이랑 인사해요');
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g1-greeting$/);
  });

  test('2학년: own scene first, then the 1학년 scene', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(2) });
    await page.goto('/home');
    await waitForEntrance(page);
    await expect(page.getByTestId('talk-entry')).toContainText('Touch Your Nose');
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g2-body$/);
  });

  test('5학년 and 6학년 start with their own grade scene', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson(5) });
    await page.goto('/home');
    await waitForEntrance(page);
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g5-directions$/);
    await page.evaluate(() => {
      localStorage.setItem('hanpan:v1:profile', JSON.stringify({ v: 2, profile: { id: 'e2e-1', nickname: '콩이', grade: 6, createdAt: '2026-11-22T00:00:00.000Z' } }));
    });
    await page.goto('/home');
    await waitForEntrance(page);
    await page.getByTestId('talk-entry').click();
    await expect(page).toHaveURL(/\/talk\/g6-hobby$/);
  });
});


/**
 * 1~2학년 회화 3턴 (정책 결정): g1-greeting / g2-body are 3 turns, 3 practice lines, 4 dots.
 * Only the limits-OFF build opens these scenes for a 1~2학년 (the limits-ON build gives the taster g3-hello).
 */
for (const sceneId of ['g1-greeting', 'g2-body'] as const) {
  const scene = loadScene(sceneId);

  test.describe(`1~2학년 회화 3턴: ${sceneId}`, () => {
    test.beforeEach(async ({ page }) => {
      await noMicrophone(page);
      await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
    });

    /** Home card → the scene → intro → start. The home card for 1~2학년 is the first scene of the band. */
    async function start(page: import('@playwright/test').Page) {
      await page.goto(`/talk/${sceneId}`);
      await expect(talk(page)).toHaveAttribute('data-phase', 'intro');
      await page.getByTestId('talk-start').click();
    }

    /** Plays the 3 turns; `firstMiss` = turn indexes answered wrong once before the right one. */
    async function playTurns(page: import('@playwright/test').Page, firstMiss: readonly number[] = []) {
      await expect(page.getByTestId('progress-dots').locator('[data-dot]')).toHaveCount(4); // 3 turns + practice
      for (let i = 0; i < 3; i++) {
        await choicesReady(page, i, scene);
        await expect(page.getByTestId('talk-choice')).toHaveCount(2);
        await expect(page.locator(`[data-dot="${i}"]`)).toHaveAttribute('data-status', 'current');
        if (firstMiss.includes(i)) {
          await wrong(page, i, 0, scene);
          await expect(talk(page)).toHaveAttribute('data-feedback', 'retry');
        }
        await answer(page, i, scene);
        await expect(talk(page)).toHaveAttribute('data-feedback', 'correct');
        await expect(page.locator(`[data-dot="${i}"]`)).toHaveAttribute('data-status', firstMiss.includes(i) ? 'revealed' : 'correct');
        // the game does not end after turn 1: turns 2 and 3 follow, then practice
        await waitNext(page, i, scene);
      }
      await expect(talk(page)).toHaveAttribute('data-phase', 'practice');
      await expect(page.locator('[data-dot="3"]')).toHaveAttribute('data-status', 'current');
    }

    /** Practice p1..p3: line i replays the answer of turn i, in order. */
    async function practiseAll(page: import('@playwright/test').Page, plan: readonly ('done' | 'skip')[]) {
      expect(plan).toHaveLength(3);
      for (const [i, step] of plan.entries()) {
        await expect(page.getByTestId('practice')).toHaveAttribute('data-index', String(i));
        await expect(page.getByTestId('practice-line')).toContainText(scene.turns[i]?.answer.line.en ?? '');
        await page.getByTestId(step === 'done' ? 'practice-done' : 'practice-skip').click();
      }
      await expect(page.getByTestId('talk-result')).toBeVisible({ timeout: 5000 });
    }

    test('3 turns then 3 practice lines then 3 stars; saved once with best 3', async ({ page }) => {
      await start(page);
      await playTurns(page);
      await practiseAll(page, ['done', 'done', 'done']);
      await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '3');
      await expect(page.locator('[data-testid="talk-stars"] [data-filled="true"]')).toHaveCount(3);
      await expect(page.getByTestId('practiced-line')).toHaveCount(3);
      const progress = await stored<{ stars: number; talks: Record<string, unknown> }>(page, progressKey);
      expect(progress?.stars).toBe(3);
      expect(progress?.talks).toEqual({ [sceneId]: { best: 3, last: '2026-11-22' } });
    });

    test('one first-try miss of 3 (67% < 80%): accuracy star is missing, 2 stars', async ({ page }) => {
      await start(page);
      await playTurns(page, [1]);
      await expect(page.locator('[data-dot="1"]')).toHaveAttribute('data-status', 'revealed');
      await practiseAll(page, ['done', 'done', 'done']);
      await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '2');
      await expect(page.locator('[data-testid="talk-stars"] [data-filled="true"]')).toHaveCount(2);
    });

    test('3 first-try hits but one practice line skipped: 2 stars; a miss and a skip: 1 star', async ({ page }) => {
      await start(page);
      await playTurns(page);
      await practiseAll(page, ['done', 'skip', 'done']);
      await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '2');
      await expect(page.getByTestId('practiced-line')).toHaveCount(3); // skipped lines are listed too

      await page.goto('/home');
      await start(page);
      await playTurns(page, [0, 2]);
      await practiseAll(page, ['skip', 'done', 'done']);
      await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '1');
    });

    for (const size of [
      { width: 390, height: 844 },
      { width: 820, height: 1180 },
    ]) {
      test(`${size.width}x${size.height}: turn 1, 2 and 3 choices and the practice buttons fit without scrolling`, async ({ page }) => {
        await page.setViewportSize(size);
        await start(page);
        for (let i = 0; i < 3; i++) {
          await choicesReady(page, i, scene);
          await expectFits(
            page,
            [page.getByTestId('mongle-bubble'), page.getByTestId('talk-choice'), page.getByTestId('listen-again'), page.getByTestId('talk-mascot')],
            `${sceneId} turn ${i}`,
          );
          await answer(page, i, scene);
          await page.waitForTimeout(700);
          await expectFits(page, [page.getByTestId('talk-choice'), page.getByTestId('answer-slot')], `${sceneId} turn ${i} after answer`);
          await waitNext(page, i, scene);
        }
        await page.waitForTimeout(700);
        await expectFits(page, [page.getByTestId('practice-line'), page.getByTestId('practice-done'), page.getByTestId('practice-skip')], `${sceneId} practice`);
        await practise(page, ['skip', 'skip', 'skip']);
      });
    }
  });
}

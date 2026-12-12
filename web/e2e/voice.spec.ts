import type { Page, Request } from '@playwright/test';
import { expect, test, setFixedTime } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets, settled } from './helpers';
import { answer, choicesReady, openTalk, talk, waitNext } from './talk';

/**
 * 따라 말하기 녹음 → 내 목소리 듣기 (ADR 0011, T98) on the production build, with Chromium's fake microphone
 * (a real MediaRecorder, real blob, real playback). 보안 정책: during and after a round nothing is sent or stored.
 */

test.use({
  // The headless shell has no getUserMedia (NotSupportedError); full Chromium in new headless mode has the
  // fake device. `npx playwright install chromium` (CI) installs both.
  channel: 'chromium',
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
});

/** Counts getUserMedia calls (the real one still runs). */
async function countMicRequests(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __micRequests: number };
    w.__micRequests = 0;
    const md = navigator.mediaDevices as MediaDevices | undefined;
    if (!md) return;
    const real = md.getUserMedia.bind(md);
    md.getUserMedia = (c?: MediaStreamConstraints) => {
      w.__micRequests += 1;
      return real(c);
    };
  });
}
const micRequests = (page: Page) => page.evaluate(() => (window as unknown as { __micRequests: number }).__micRequests);

/** Every request of the page, with method and body size (M3). */
function trackRequests(page: Page): Request[] {
  const all: Request[] = [];
  page.on('request', (r) => all.push(r));
  return all;
}

async function toPractice(page: Page): Promise<void> {
  await openTalk(page);
  await page.getByTestId('talk-start').click();
  for (let i = 0; i < 3; i++) {
    await choicesReady(page, i);
    await answer(page, i);
    await waitNext(page, i);
  }
  await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '0');
}

const area = (page: Page) => page.getByTestId('voice-area');

/** Storage after the round: no audio, no blob: URL anywhere (M3). */
async function deviceStorage(page: Page) {
  return page.evaluate(async () => {
    const values: string[] = [];
    for (const s of [localStorage, sessionStorage]) {
      for (let i = 0; i < s.length; i++) {
        const k = s.key(i) ?? '';
        values.push(`${k}=${s.getItem(k) ?? ''}`);
      }
    }
    const dbs = 'databases' in indexedDB ? (await indexedDB.databases()).map((d) => d.name ?? '') : [];
    const cacheKeys = 'caches' in window ? await caches.keys() : [];
    return { values, dbs, cacheKeys };
  });
}

function expectNothingSent(requests: readonly Request[], from: number) {
  const during = requests.slice(from);
  const writes = during.filter((r) => r.method() !== 'GET' && r.method() !== 'HEAD');
  expect(writes.map((r) => `${r.method()} ${r.url()}`), 'no POST/PUT/… during the round').toEqual([]);
  const bodies = during.filter((r) => (r.postDataBuffer()?.length ?? 0) > 0);
  expect(bodies.map((r) => r.url()), 'no request body at all').toEqual([]);
  // blob: reads are the page playing its own in-memory recording (GET only, checked above); anything else
  // must stay on this origin and carry no audio.
  const outgoing = during.filter((r) => !r.url().startsWith('blob:') && !r.url().startsWith('data:'));
  const audio = outgoing.filter((r) => /audio|webm|ogg|mp4|wav/i.test(r.headers()['content-type'] ?? ''));
  expect(audio.map((r) => r.url()), 'no audio leaves the page').toEqual([]);
  const foreign = outgoing.filter((r) => new URL(r.url()).origin !== new URL(requests[0]?.url() ?? r.url()).origin);
  expect(foreign.map((r) => r.url()), 'no other host').toEqual([]);
  const api = during.filter((r) => new URL(r.url()).pathname.startsWith('/api'));
  expect(api.map((r) => r.url()), 'no /api call').toEqual([]);
}

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
  await countMicRequests(page);
});

test.describe('allowed (fake microphone)', () => {
  test.use({ permissions: ['microphone'] });

  test('3~4학년: "했어요" before recording stays on the line (note + hop); after recording it moves on', async ({ page }, info) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await toPractice(page);
    const done = page.getByTestId('practice-done');
    await expect(done).toHaveAttribute('aria-disabled', 'true');
    await done.click({ force: true }); // Playwright treats aria-disabled as not enabled; a finger still taps it
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '0');
    await expect(page.getByTestId('practice-lock-note')).toHaveText('먼저 말해 보기를 눌러요');
    await expect(page.getByTestId('talk-result')).toHaveCount(0);
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);
    await page.screenshot({ path: `${process.env.LOCK_SHOT_DIR ?? "test-results"}/lock-3-4-${info.project.name}.png` });
    await page.getByTestId('voice-record').click();
    await page.getByTestId('voice-guide-yes').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    await page.waitForTimeout(900);
    await page.getByTestId('voice-stop').click();
    await expect(area(page)).toHaveAttribute('data-state', /recorded|playingMine/);
    await done.click();
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '1');
    await expect(done).toHaveAttribute('aria-disabled', 'true');
  });

  test('3~4학년: guide once → record → stop → my voice → record again; nothing sent or stored (M3)', async ({ page }) => {
    test.slow(); // the whole talk + two recordings: over 30s on a loaded CI runner
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    const requests = trackRequests(page);
    await toPractice(page);
    const from = requests.length;

    // idle: record pill, "했어요"·"건너뛰기" stay
    await expect(area(page)).toHaveAttribute('data-state', 'idle');
    await expect(page.getByTestId('voice-record')).toHaveText('말해 보기');
    await expect(page.getByTestId('voice-recording')).toHaveCount(0);
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await expectNoSeriousA11yViolations(page);

    // first tap: the guide, and no permission request yet
    await page.getByTestId('voice-record').click();
    const guide = page.getByTestId('voice-guide');
    await expect(guide).toBeVisible();
    await expect(guide).toContainText('마이크로 내 목소리를 들어 봐요!');
    await expect(guide).toContainText('녹음은 저장되지 않아요. 끝나면 사라져요.');
    await expect(guide).toContainText('혼자 조용한 곳에서 해요.');
    await expect(page.getByTestId('voice-guide-yes')).toBeFocused();
    expect(await micRequests(page)).toBe(0);
    await settled(guide); // axe reads contrast from opacity: let the sheet finish fading in
    await expectNoSeriousA11yViolations(page);
    // "안 할래요": closed, still nothing asked
    await page.getByTestId('voice-guide-no').click();
    await expect(guide).toHaveCount(0);
    expect(await micRequests(page)).toBe(0);
    // Esc also closes
    await page.getByTestId('voice-record').click();
    await expect(guide).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(guide).toHaveCount(0);
    expect(await micRequests(page)).toBe(0);

    await page.getByTestId('voice-record').click();
    await page.getByTestId('voice-guide-yes').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    expect(await micRequests(page)).toBe(1);
    const panel = page.getByTestId('voice-recording');
    await expect(panel).toContainText('녹음 중');
    await expect(panel).toContainText('다 말하면 눌러요');
    await expect(page.getByTestId('voice-live')).toHaveText('녹음 중');
    await expect(page.getByTestId('speaker-button')).toBeDisabled();
    await expect(page.getByLabel('천천히 듣기')).toBeDisabled();
    await expect(page.getByTestId('practice-done')).toHaveAttribute('aria-disabled', 'true'); // not recorded yet
    const height = await area(page).evaluate((el) => el.getBoundingClientRect().height);
    expect(height).toBe(120);
    await expectTouchTargets(page);
    await settled(panel); // the recording panel fades in
    await expectNoSeriousA11yViolations(page);

    await page.waitForTimeout(900);
    await page.getByTestId('voice-stop').click();
    await expect(page.getByTestId('voice-replay')).toBeVisible();
    await expect(page.getByTestId('voice-recording')).toHaveCount(0);
    await expect(page.getByTestId('voice-live')).toHaveText('녹음 끝');
    // my voice plays by itself once, then the "했어요" button nudges
    await expect(area(page)).toHaveAttribute('data-state', 'recorded', { timeout: 5000 });
    expect(await page.locator('audio').count()).toBe(0); // no <audio controls> (M4)
    await expect(page.getByTestId('voice-retry')).toHaveText('다시 녹음');
    await expectTouchTargets(page);
    await settled(page.getByTestId('voice-retry')); // my-voice controls fade in
    await expectNoSeriousA11yViolations(page);

    // my voice again, then Mongle: one sound at a time
    await page.getByTestId('voice-mine').click();
    await expect(area(page)).toHaveAttribute('data-state', 'playingMine');
    await page.getByTestId('speaker-button').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recorded');

    // record again: no guide this time
    await page.getByTestId('voice-retry').click();
    await expect(page.getByTestId('voice-guide')).toHaveCount(0);
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    expect(await micRequests(page)).toBe(2);
    // "했어요" while recording: freed, next line starts idle
    await page.getByTestId('practice-done').click();
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '1');
    await expect(area(page)).toHaveAttribute('data-state', 'idle');
    // the guide is once per round
    await page.getByTestId('voice-record').click();
    await expect(page.getByTestId('voice-guide')).toHaveCount(0);
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    await page.getByTestId('practice-skip').click();
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '2');
    // locked again on the new line: a tap stays here and hops the record button
    await expect(page.getByTestId('practice-done')).toHaveAttribute('aria-disabled', 'true');
    await page.getByTestId('practice-done').click({ force: true });
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '2');
    await expect(page.getByTestId('practice-lock-note')).toBeVisible();
    await page.getByTestId('voice-record').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    await page.waitForTimeout(900);
    await page.getByTestId('voice-stop').click();
    await expect(area(page)).toHaveAttribute('data-state', /recorded|playingMine/);
    await expect(page.getByTestId('practice-done')).not.toHaveAttribute('aria-disabled', 'true');
    await page.getByTestId('practice-done').click();
    await expect(page.getByTestId('talk-result')).toBeVisible({ timeout: 5000 });

    expectNothingSent(requests, from);
    const stored = await deviceStorage(page);
    expect(stored.values.filter((v) => /blob:|audio|webm|data:/i.test(v))).toEqual([]);
    expect(stored.dbs).toEqual([]);
    expect(stored.cacheKeys).toEqual([]);
  });

  test('5초 auto stop: the ring fills and the panel turns into my voice by itself', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('5-6') });
    await toPractice(page);
    await page.getByTestId('voice-record').click();
    await expect(page.getByTestId('voice-guide')).toContainText('녹음은 이 기기에서만 재생되고, 저장·전송되지 않아요.');
    await page.getByTestId('voice-guide-yes').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    await expect(page.getByTestId('voice-replay')).toBeVisible({ timeout: 8000 });
  });

  test('1~2학년: big record button, icon-only replay controls, one-line sign', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('1-2') });
    await toPractice(page);
    await expect(page.getByTestId('voice-record')).toHaveText('말해 봐요!');
    const box = await page.getByTestId('voice-record').boundingBox();
    expect(box?.height).toBe(72);
    await page.getByTestId('voice-record').click();
    await expect(page.getByTestId('voice-guide')).not.toContainText('조용한');
    await page.getByTestId('voice-guide-yes').click();
    await expect(page.getByTestId('voice-recording')).toHaveText('녹음 중!');
    await page.waitForTimeout(700);
    await page.getByTestId('voice-stop').click();
    await expect(page.getByTestId('voice-retry')).toHaveText('');
    await expect(page.getByTestId('voice-retry')).toHaveAttribute('aria-label', '다시 녹음');
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('leaving while recording ("그만하기") and a hidden page free the microphone', async ({ page }) => {
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await page.addInitScript(() => {
      const w = window as unknown as { __live: number };
      w.__live = 0;
      const md = navigator.mediaDevices;
      const real = md.getUserMedia.bind(md);
      md.getUserMedia = async (c?: MediaStreamConstraints) => {
        const s = await real(c);
        for (const t of s.getTracks()) {
          w.__live += 1;
          const stop = t.stop.bind(t);
          let stopped = false;
          t.stop = () => {
            if (!stopped) w.__live -= 1;
            stopped = true;
            stop();
          };
        }
        return s;
      };
    });
    const live = () => page.evaluate(() => (window as unknown as { __live: number }).__live);
    await toPractice(page);
    await page.getByTestId('voice-record').click();
    await page.getByTestId('voice-guide-yes').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    expect(await live()).toBe(1);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    });
    await expect(area(page)).toHaveAttribute('data-state', 'idle');
    expect(await live()).toBe(0);

    await page.getByTestId('voice-record').click();
    await expect(area(page)).toHaveAttribute('data-state', 'recording');
    expect(await live()).toBe(1);
    await page.getByLabel('나가기').click();
    expect(await live()).toBe(0);
    await page.getByText('그만하기').click();
    await expect(page).toHaveURL(/\/home$/);
  });
});

test.describe('denied', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      const w = window as unknown as { __micRequests: number; __micAllowed: boolean };
      const real = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
      w.__micAllowed = false;
      navigator.mediaDevices.getUserMedia = (c?: MediaStreamConstraints) => {
        w.__micRequests += 1;
        if (w.__micAllowed) return real(c);
        return Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
      };
      // what the browser says after the child allowed the microphone in the settings
      const perms = navigator.permissions;
      const query = perms.query.bind(perms);
      perms.query = (d: PermissionDescriptor) =>
        d.name === ('microphone' as PermissionName)
          ? Promise.resolve({ state: w.__micAllowed ? 'granted' : 'prompt', onchange: null } as unknown as PermissionStatus)
          : query(d);
    });
  });

  for (const band of ['3-4', '1-2'] as const) {
    test(`${band}: "마이크 켜는 방법" sheet opens and closes; "했어요" works; back from the settings the mic works again in the same round`, async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson(band) });
      await toPractice(page);
      await page.getByTestId('voice-record').click();
      await page.getByTestId('voice-guide-yes').click();
      await expect(page.getByTestId('voice-fallback')).toBeVisible();
      // the child is never stuck
      await expect(page.getByTestId('practice-done')).not.toHaveAttribute('aria-disabled', 'true');
      const help = page.getByTestId('voice-help');
      await expect(help).toHaveText('마이크 켜는 방법');
      expect((await help.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(56);
      await expectTouchTargets(page);
      await help.click();
      const sheet = page.getByTestId('mic-help');
      await expect(sheet).toBeVisible();
      await expect(sheet.locator('li')).toHaveCount(4);
      await expect(sheet.locator('li').nth(0)).toContainText('사이트 설정 → 마이크 허용'); // project UA is Desktop Chrome on Linux -> generic steps
      await expect(sheet.locator('li').nth(3)).toContainText('다시 "말해 보기"');
      await settled(sheet);
      await expectNoSeriousA11yViolations(page);
      await page.getByTestId('mic-help-close').click();
      await expect(sheet).toHaveCount(0);
      // closing re-checks: the permission still is not granted, but the round is open again, so the line is locked again and tryable
      await expect(page.getByTestId('voice-record')).toBeVisible();
      // second failure: unavailable again, "했어요" open
      await page.getByTestId('voice-record').click();
      await expect(page.getByTestId('voice-fallback')).toBeVisible();
      await expect(page.getByTestId('practice-done')).not.toHaveAttribute('aria-disabled', 'true');

      // allowed in the settings, back to the page
      await page.context().grantPermissions(['microphone']);
      await page.evaluate(() => {
        (window as unknown as { __micAllowed: boolean }).__micAllowed = true;
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await expect(page.getByTestId('voice-record')).toBeVisible();
      await page.getByTestId('voice-record').click();
      await expect(area(page)).toHaveAttribute('data-state', 'recording');
      await page.waitForTimeout(700);
      await page.getByTestId('voice-stop').click();
      await expect(area(page)).toHaveAttribute('data-state', /recorded|playingMine/, { timeout: 5000 });
      await page.getByTestId('practice-done').click();
      await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '1');
    });
  }

  for (const band of ['3-4', '1-2'] as const) {
    test(`${band}: one quiet line, never asked again, "했어요" finishes with 3 stars; nothing sent or stored`, async ({ page }) => {
      await seed(page, { [PROFILE_KEY]: profileJson(band) });
      const requests = trackRequests(page);
      await toPractice(page);
      const from = requests.length;
      await page.getByTestId('voice-record').click();
      await page.getByTestId('voice-guide-yes').click();
      const line = page.getByTestId('voice-fallback');
      await expect(line).toHaveText(band === '1-2' ? '소리 내어 말해요!' : '마이크 없이 소리 내어 말해 봐요');
      await expect(page.getByTestId('voice-record')).toHaveCount(0);
      await expect(area(page)).toHaveAttribute('data-state', 'unavailable');
      const colour = await line.evaluate((el) => getComputedStyle(el).color);
      expect(colour).toBe('rgb(90, 101, 115)'); // ink-soft, no warning colour
      await expectTouchTargets(page);
      await expectNoSeriousA11yViolations(page);
      for (let i = 0; i < 3; i++) {
        await expect(page.getByTestId('practice')).toHaveAttribute('data-index', String(i));
        await expect(page.getByTestId('voice-fallback')).toBeVisible();
        await page.getByTestId('practice-done').click();
      }
      await expect(page.getByTestId('talk-result')).toBeVisible({ timeout: 5000 });
      await expect(page.getByTestId('talk-result')).toHaveAttribute('data-stars', '3');
      expect(await micRequests(page)).toBe(1); // asked once, never again this round
      expectNothingSent(requests, from);
      const stored = await deviceStorage(page);
      expect(stored.values.filter((v) => /blob:|audio|webm|data:/i.test(v))).toEqual([]);
    });
  }
});

test.describe('unsupported', () => {
  test('no MediaRecorder: no record button, the screen is the old one', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined });
    });
    await seed(page, { [PROFILE_KEY]: profileJson('3-4') });
    await toPractice(page);
    await expect(page.getByTestId('voice-area')).toHaveCount(0);
    await expect(talk(page)).toHaveAttribute('data-phase', 'practice');
    await page.getByTestId('practice-done').click();
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', '1');
  });
});

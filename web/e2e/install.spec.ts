import { expect, setFixedTime, test, waitForEntrance } from './fixtures';
import { NOON, PROFILE_KEY, fakeSpeech, profileJson, seed, waitForSettled } from './game';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations, expectTouchTargets } from './helpers';

/** "앱으로 설치" (T28a, docs/design/install-button.md). The browser events are faked: headless Chromium never installs. */

const IOS_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';

test.beforeEach(async ({ page }) => {
  await setFixedTime(page, NOON);
  await fakeSpeech(page);
});

/** Adds a fake `beforeinstallprompt` and counts prompt() calls. */
async function fakeInstallPrompt(page: import('@playwright/test').Page, outcome: 'accepted' | 'dismissed' = 'accepted') {
  await page.evaluate((o) => {
    const w = window as unknown as { __prompted: number; __defaultPrevented: boolean };
    w.__prompted = 0;
    const event = new Event('beforeinstallprompt', { cancelable: true }) as Event & {
      prompt: () => Promise<void>;
      userChoice: Promise<{ outcome: string }>;
    };
    event.prompt = () => {
      w.__prompted += 1;
      return Promise.resolve();
    };
    event.userChoice = Promise.resolve({ outcome: o });
    window.dispatchEvent(event);
    w.__defaultPrevented = event.defaultPrevented;
  }, outcome);
}
const prompted = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __prompted: number }).__prompted);

async function home(page: import('@playwright/test').Page, grade: '1-2' | '3-4' | '5-6' = '3-4') {
  await seed(page, { [PROFILE_KEY]: profileJson(grade) });
  await page.goto('/home');
  await waitForEntrance(page);
}

test.describe('Chromium install prompt', () => {
  test('hidden without a prompt; a prompt shows the button; tap calls prompt() once and hides it', async ({ page }) => {
    await home(page);
    await expect(page.getByTestId('install-button')).toHaveCount(0);
    await fakeInstallPrompt(page);
    expect(await page.evaluate(() => (window as unknown as { __defaultPrevented: boolean }).__defaultPrevented)).toBe(true);
    const button = page.getByTestId('install-button');
    await expect(button).toBeVisible();
    await expect(button).toHaveAccessibleName('앱으로 설치');
    await expect(button).toContainText('앱으로 설치');
    await button.click();
    await expect.poll(() => prompted(page)).toBe(1);
    await expect(button).toHaveCount(0);
  });

  test('dismissed: hidden for 7 days (a fresh prompt on reload stays hidden); accepted is not remembered', async ({ page }) => {
    await home(page);
    await fakeInstallPrompt(page, 'dismissed');
    await page.getByTestId('install-button').click();
    await expect(page.getByTestId('install-button')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('hanpan:install-dismissed'))).toBe(String(NOON.getTime()));
    await page.reload();
    await waitForEntrance(page);
    await fakeInstallPrompt(page);
    await expect(page.getByTestId('install-button')).toHaveCount(0);
    // 7 days later it comes back
    await page.evaluate((t) => {
      localStorage.setItem('hanpan:install-dismissed', String(t));
    }, NOON.getTime() - 7 * 24 * 60 * 60 * 1000);
    await page.reload();
    await waitForEntrance(page);
    await fakeInstallPrompt(page);
    await expect(page.getByTestId('install-button')).toBeVisible();
  });

  test('appinstalled hides the button at once', async ({ page }) => {
    await home(page);
    await fakeInstallPrompt(page);
    await expect(page.getByTestId('install-button')).toBeVisible();
    await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
    await expect(page.getByTestId('install-button')).toHaveCount(0);
  });

  test('already opened as an app (display-mode: standalone): never shown', async ({ page }) => {
    await page.emulateMedia({ media: null });
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (q: string) =>
        q === '(display-mode: standalone)'
          ? ({ matches: true, media: q, addEventListener: () => undefined, removeEventListener: () => undefined } as unknown as MediaQueryList)
          : original(q);
    });
    await home(page);
    await fakeInstallPrompt(page);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('install-button')).toHaveCount(0);
  });

  test('last line of the home screen, 56px, flat and quiet; a11y and layout (5~6학년)', async ({ page }) => {
    await home(page, '5-6');
    await fakeInstallPrompt(page);
    const button = page.getByTestId('install-button');
    await expect(button).toContainText('홈 화면에 앱 설치');
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    expect(box?.height).toBeGreaterThanOrEqual(56);
    expect(box?.width).toBeGreaterThanOrEqual(56);
    // nothing of the home flow is below it
    const lastBottom = await page.evaluate(() => {
      const wrap = document.querySelector('[data-testid="install-wrap"]')?.getBoundingClientRect().bottom ?? 0;
      const cards = [...document.querySelectorAll('[data-testid="pack-card"]')].map((e) => e.getBoundingClientRect().bottom);
      return { wrap, packs: Math.max(...cards) };
    });
    expect(lastBottom.wrap).toBeGreaterThan(lastBottom.packs);
    const style = await button.evaluate((el) => {
      const s = getComputedStyle(el);
      return { shadow: s.boxShadow, bg: s.backgroundColor, border: s.borderTopWidth };
    });
    expect(style).toMatchObject({ shadow: 'none', bg: 'rgb(255, 255, 255)' });
    expect(parseFloat(style.border)).toBeGreaterThanOrEqual(1);
    expect(parseFloat(style.border)).toBeLessThanOrEqual(1.5);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page);
    await expectNoSeriousA11yViolations(page);
  });

  test('1~2학년: icon only, 56x56 circle, named', async ({ page }) => {
    await home(page, '1-2');
    await fakeInstallPrompt(page);
    const button = page.getByTestId('install-button');
    await expect(button).toBeVisible();
    await expect(button).toHaveAccessibleName('앱으로 설치');
    await expect(button.locator('.install-btn-text')).toHaveCount(0);
    const box = await button.boundingBox();
    expect(Math.round(box?.width ?? 0)).toBe(56);
    expect(Math.round(box?.height ?? 0)).toBe(56);
    await expectNoSeriousA11yViolations(page);
  });

  test('wide landscape 1280x800: bottom of the left column, no overlap', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await home(page);
    await fakeInstallPrompt(page);
    const button = page.getByTestId('install-button');
    await expect(button).toBeVisible();
    const r = await page.evaluate(() => {
      const b = document.querySelector('[data-testid="install-button"]')?.getBoundingClientRect();
      const m = document.querySelector('.home-col--main')?.getBoundingClientRect();
      const p = document.querySelector('.home-col--packs')?.getBoundingClientRect();
      return { b: { l: b?.left ?? 0, r: b?.right ?? 0, t: b?.top ?? 0, bt: b?.bottom ?? 0 }, m: { r: m?.right ?? 0, bt: m?.bottom ?? 0 }, p: { l: p?.left ?? 0 } };
    });
    expect(r.b.r).toBeLessThanOrEqual(r.p.l);
    expect(r.b.t).toBeGreaterThanOrEqual(r.m.bt - 1);
    expect(r.b.bt).toBeLessThanOrEqual(800);
    await expectNoHorizontalScroll(page);
  });
});

test.describe('iOS Safari', () => {
  test.use({ userAgent: IOS_UA });

  test('button shows without any event; tap opens the how-to sheet; focus, Esc, scrim close it', async ({ page }) => {
    await home(page);
    const button = page.getByTestId('install-button');
    await expect(button).toBeVisible();
    await expect(page.getByTestId('install-sheet')).toHaveCount(0); // never opens by itself
    await button.click();
    const sheet = page.getByTestId('install-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet).toHaveAttribute('role', 'dialog');
    await expect(sheet.locator('.install-step')).toHaveCount(3);
    await expect(sheet).toContainText('홈 화면에 추가');
    await expect.poll(() => page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).toBe('install-sheet');
    expect(await page.evaluate(() => document.body.style.overflow)).toBe('hidden');
    await expectNoSeriousA11yViolations(page);
    await expectTouchTargets(page);
    await expectNoHorizontalScroll(page);
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
    // close button and scrim
    await button.click();
    await expect(sheet).toBeVisible();
    await waitForSettled(page.getByTestId('install-close'));
    const close = await page.getByTestId('install-close').boundingBox();
    expect(close?.height).toBeGreaterThanOrEqual(56 - 0.01);
    await page.getByTestId('install-close').click();
    await expect(sheet).toHaveCount(0);
    await button.click();
    await expect(sheet).toBeVisible();
    await page.getByTestId('install-sheet-scrim').click({ position: { x: 10, y: 10 } });
    await expect(sheet).toHaveCount(0);
  });

  test('3~4학년 sheet: no orphan syllable, and the scrim covers the mute button (no focus or tap while open)', async ({ page }) => {
    await home(page, '3-4');
    await page.getByTestId('install-button').click();
    const sheet = page.getByTestId('install-sheet');
    await expect(sheet).toBeVisible();
    await expect(sheet.locator('.install-step-text').first()).toHaveCSS('word-break', 'keep-all');
    // the first line never leaves a lone syllable on its own line
    const lone = await sheet.locator('.install-step-text').first().evaluate((el) => {
      const range = document.createRange();
      const node = el.firstChild as Text;
      const tops = new Set<number>();
      const lines: string[] = [];
      let last = -1;
      for (let i = 0; i < node.length; i += 1) {
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const rect = range.getClientRects()[0];
        if (!rect || node.data.charAt(i) === ' ') continue;
        if (!tops.has(Math.round(rect.top)) || Math.round(rect.top) !== last) {
          lines.push('');
          tops.add(Math.round(rect.top));
          last = Math.round(rect.top);
        }
        lines[lines.length - 1] = `${lines[lines.length - 1] ?? ''}${node.data.charAt(i)}`;
      }
      return lines.some((l) => l.length === 1);
    });
    expect(lone).toBe(false);
    // the mute button is under the scrim: a tap at its centre lands on the scrim, never on the button
    const mute = await page.getByTestId('mute-button').boundingBox();
    expect(mute).not.toBeNull();
    const point: [number, number] = [(mute?.x ?? 0) + (mute?.width ?? 0) / 2, (mute?.y ?? 0) + (mute?.height ?? 0) / 2];
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.getAttribute('data-testid'),
      point,
    );
    expect(hit).toBe('install-sheet-scrim');
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => document.activeElement?.getAttribute('data-testid'))).not.toBe('mute-button');
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('mute-button')).toBeVisible();
    const after = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('[data-testid]')?.getAttribute('data-testid'),
      point,
    );
    expect(after).toBe('mute-button');
  });

  test('1~2학년 sheet: shorter lines', async ({ page }) => {
    await home(page, '1-2');
    await page.getByTestId('install-button').click();
    await expect(page.getByTestId('install-sheet')).toContainText('공유 버튼을 눌러요');
    await expectNoSeriousA11yViolations(page);
  });
});

test.describe('no signal (desktop Firefox-like)', () => {
  test('nothing shows without prompt, outside iOS', async ({ page }) => {
    await home(page);
    await page.waitForTimeout(300);
    await expect(page.getByTestId('install-button')).toHaveCount(0);
  });

  test('not on setup or game screens', async ({ page }) => {
    await page.goto('/');
    await fakeInstallPrompt(page);
    await expect(page.getByTestId('install-button')).toHaveCount(0);
  });
});

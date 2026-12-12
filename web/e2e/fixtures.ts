import { test as base, expect, type Page } from '@playwright/test';
import { trackConsole } from './helpers';

/** Every test fails if the page logs a console error/warning or throws. */
export const test = base.extend<{ consoleMessages: string[] }>({
  consoleMessages: [
    async ({ page }, use) => {
      const messages = trackConsole(page);
      await use(messages);
      expect(messages, 'console errors/warnings').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/** Counts oscillators created by any AudioContext, so tests can tell whether sound played. */
export async function instrumentAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as { __oscCount: number };
    w.__oscCount = 0;
    const proto = window.AudioContext.prototype;
    // eslint-disable-next-line @typescript-eslint/unbound-method -- re-bound below with the real `this`
    const original = proto.createOscillator;
    proto.createOscillator = function createOscillator(this: AudioContext): OscillatorNode {
      w.__oscCount += 1;
      return original.call(this);
    };
  });
}

export async function oscillatorCount(page: Page): Promise<number> {
  return page.evaluate(() => (window as unknown as { __oscCount: number }).__oscCount);
}

/** Opens the dev-only design showcase and waits for its lazy chunk and entrance (ADR 0009 3절). */
export async function openShowcase(page: Page): Promise<void> {
  await page.goto('/dev/showcase');
  await page.locator('section.panel').first().waitFor();
  await waitForEntrance(page);
}

/** Wait until the staggered entrance of every section has finished. */
export async function waitForEntrance(page: Page): Promise<void> {
  await page.waitForFunction(() => {
    const panels = [...document.querySelectorAll('.panel, .card-shell, .info-card, .app-screen, [data-entrance]')];
    return (
      panels.length > 0 &&
      panels.every((p) => {
        const s = getComputedStyle(p);
        return s.opacity === '1' && (s.transform === 'none' || s.transform === 'matrix(1, 0, 0, 1, 0, 0)');
      })
    );
  });
  await page.evaluate(() => document.fonts.ready);
}

/** Scale factor (a of the matrix) of an element's computed transform. */
export async function scaleOf(page: Page, selector: string): Promise<number> {
  return page.locator(selector).first().evaluate((el) => {
    const t = getComputedStyle(el).transform;
    if (t === 'none') return 1;
    return new DOMMatrixReadOnly(t).a;
  });
}

/** Press and hold with a real touch (pointerType "touch"), like a child's finger. Returns a release function. */
export async function touchHold(page: Page, selectorOrBox: { x: number; y: number; width: number; height: number }) {
  const client = await page.context().newCDPSession(page);
  const x = selectorOrBox.x + selectorOrBox.width / 2;
  const y = selectorOrBox.y + selectorOrBox.height / 2;
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
  return async () => {
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await client.detach();
  };
}

/** Vertical offset (f of the matrix) of an element's computed transform, in px. */
export async function translateYOf(page: Page, selector: string): Promise<number> {
  return page.locator(selector).first().evaluate((el) => {
    const t = getComputedStyle(el).transform;
    if (t === 'none') return 0;
    return new DOMMatrixReadOnly(t).f;
  });
}

/**
 * Freezes only `Date` (new Date() / Date.now()) at `time`, now and after every navigation or reload; timers, rAF and
 * performance.now stay real. Use this instead of `page.clock.setFixedTime`: Playwright's fake clock also fakes
 * performance.now, which keeps counting from the moment the clock was installed across reloads while the browser's
 * animation frames restart, so every Framer Motion animation after a reload stalls for as long as the page had lived
 * (seconds under load, which made flows with a reload or second goto flaky at any time of day).
 */
export async function setFixedTime(page: Page, time: Date): Promise<void> {
  const ms = time.getTime();
  const install = (fixed: number) => {
    const w = window as unknown as { __fixedMs?: number };
    const first = w.__fixedMs === undefined;
    w.__fixedMs = fixed;
    if (!first) return;
    const RealDate = Date;
    class FakeDate extends RealDate {
      constructor(...args: [] | [string | number | Date]) {
        super(...((args.length === 0 ? [w.__fixedMs as number] : args) as [number]));
      }
      static override now(): number {
        return w.__fixedMs as number;
      }
    }
    globalThis.Date = FakeDate as DateConstructor;
  };
  await page.addInitScript(install, ms);
  await page.evaluate(install, ms).catch(() => undefined); // before the first goto there is no page to update yet
}

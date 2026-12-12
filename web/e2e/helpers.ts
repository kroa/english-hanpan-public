import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

/** Fail on any axe violation with impact critical or serious. */
export async function expectNoSeriousA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();
  const serious = results.violations
    .filter((v) => v.impact === 'critical' || v.impact === 'serious')
    .map((v) => `${v.id} (${String(v.impact)}): ${v.nodes.map((n) => n.target.join(' ')).join(', ')}`);
  expect(serious, 'axe critical/serious violations').toEqual([]);
}

/** Collect console errors/warnings and uncaught page errors for later assertion. */
export function trackConsole(page: Page): string[] {
  const messages: string[] = [];
  page.on('console', (msg) => {
    // Dev-server-only notice from framer-motion when the test itself turns on reduced motion; stripped from
    // production builds. Every other error/warning still fails the test.
    if (msg.type() === 'warning' && msg.text().startsWith('You have Reduced Motion enabled on your device.')) return;
    if (msg.type() === 'error' || msg.type() === 'warning') {
      messages.push(`[${msg.type()}] ${msg.text()}`);
    }
  });
  page.on('pageerror', (err) => messages.push(`[pageerror] ${err.message}`));
  return messages;
}

/** Assert the document does not scroll horizontally. */
export async function expectNoHorizontalScroll(page: Page): Promise<void> {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

/**
 * G4: every visible button, link and radio is at least 56x56 px. Returns nothing; fails with the list of
 * offenders (accessible name and size) so a regression names what shrank.
 */
export async function expectTouchTargets(page: Page, min = 56): Promise<void> {
  const small = await page.evaluate((limit) => {
    const out: string[] = [];
    for (const el of document.querySelectorAll<HTMLElement>('button, a[href], [role="button"], [role="radio"]')) {
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) continue;
      if (r.width < limit - 0.5 || r.height < limit - 0.5) {
        const name = el.getAttribute('aria-label') ?? el.textContent.trim();
        out.push(`${name} ${Math.round(r.width)}x${Math.round(r.height)}`);
      }
    }
    return out;
  }, min);
  expect(small, `touch targets under ${min}px`).toEqual([]);
}

/** Visible text outside buttons (sr-only and aria-hidden excluded). */
export async function visibleTextOutsideButtons(page: Page, root: string): Promise<string[]> {
  return page.locator(root).evaluate((rootEl) => {
    const texts: string[] = [];
    const walker = document.createTreeWalker(rootEl, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent?.trim() ?? '';
      const parent = node.parentElement;
      if (!text || !parent) continue;
      if (parent.closest('button, [aria-hidden="true"]')) continue;
      if (!parent.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const r = parent.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // sr-only live region
      texts.push(text);
    }
    return texts;
  });
}

/** Waits until an entering sheet/panel is fully opaque and has stopped moving (two equal boxes 120ms apart). */
export async function settled(locator: Locator): Promise<void> {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = await locator.evaluate((el) => {
          let o = 1;
          for (let n: Element | null = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
          const r = el.getBoundingClientRect();
          return `${o.toFixed(2)}|${Math.round(r.y)}|${Math.round(r.height)}`;
        });
        const ok = now === last && now.startsWith('1.00|');
        last = now;
        return ok;
      },
      { intervals: [120], timeout: 5000 },
    )
    .toBe(true);
}

/** Overlay mascot never touches the sticker grid or the name box: at least 12px of clear space (sticker-screens.md 2절). */
export async function expectRewardMascotClear(page: Page, minGap = 12): Promise<void> {
  const mascot = await page.locator('.sticker-reward-mascot').boundingBox();
  if (!mascot) throw new Error('no mascot box');
  for (const sel of ['.sticker-reward-row', '.sticker-reward-text']) {
    const box = await page.locator(sel).boundingBox();
    if (!box) throw new Error(`no box for ${sel}`);
    const dx = Math.max(box.x - (mascot.x + mascot.width), mascot.x - (box.x + box.width), 0);
    const dy = Math.max(box.y - (mascot.y + mascot.height), mascot.y - (box.y + box.height), 0);
    expect(Math.max(dx, dy), `mascot gap to ${sel}`).toBeGreaterThanOrEqual(minGap - 0.5);
  }
}

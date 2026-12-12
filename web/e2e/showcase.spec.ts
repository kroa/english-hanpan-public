import {
  expect,
  instrumentAudio,
  oscillatorCount,
  scaleOf,
  test,
  touchHold,
  translateYOf,
  waitForEntrance,
  openShowcase,
} from './fixtures';
import { expectNoHorizontalScroll, expectNoSeriousA11yViolations } from './helpers';
import type { Page } from '@playwright/test';

const SECTION_TITLES = ['마스코트 몽글', '버튼', '아이콘 버튼', '카드', '정보 카드', '별', '진행 바', '보상 팝업'];
const ICON_LABELS = ['뒤로', '홈', '소리 듣기', '시작', '다음', '힌트', '별', '스티커', '연속 출석', '부모님', '추가', '잠김'];
const MINT = 'rgb(95, 217, 181)';
const MINT_EDGE = 'rgb(47, 165, 132)';
const LINE = 'rgb(226, 221, 211)';
const NAVY = 'rgb(31, 27, 45)';
/** --shadow-card is a transparent zero shadow ("no shadow"); either computed form means nothing is drawn. */
const NO_SHADOW = /^(none|rgba\(0, 0, 0, 0\) 0px 0px 0px 0px)$/;

/** What this browser computes for --border-card's 1.5px width (Chrome snaps it to device pixels). */
async function cardLineWidth(page: Page): Promise<string> {
  return page.evaluate(() => {
    const probe = document.createElement('div');
    probe.style.border = 'var(--border-card)';
    document.body.append(probe);
    const width = getComputedStyle(probe).borderTopWidth;
    probe.remove();
    return width;
  });
}
const MASCOT_NAMES = [
  '몽글 기본',
  '몽글 기쁨(정답·점프)',
  '몽글 다시 해보자',
  '몽글 생각·듣는 중',
  '몽글 놀란 표정',
  '몽글 졸린 표정',
];

test.beforeEach(async ({ page }) => {
  await instrumentAudio(page);
  await openShowcase(page);
});

test.describe('layout and order', () => {
  test('sections appear in the specified order, top to bottom', async ({ page }) => {
    const headings = page.locator('section.panel h2');
    await expect(headings).toHaveText(SECTION_TITLES);
    const tops = await headings.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().top));
    expect([...tops].sort((a, b) => a - b)).toEqual(tops);
    await expect(page.getByTestId('mute-button')).toBeVisible();
  });

  test('all six mascot expressions render with accessible names', async ({ page }) => {
    const section = page.locator('[data-section="mascot"]');
    for (const name of MASCOT_NAMES) {
      await expect(section.getByRole('img', { name, exact: true })).toBeVisible();
    }
    await expect(section.locator('.mascot')).toHaveCount(6);
  });

  test('idle mascots breathe and blink', async ({ page }) => {
    const anims = await page
      .locator('[data-section="mascot"] .mascot')
      .evaluateAll((els) =>
        els.map((el) => {
          const body = el.querySelector('.mascot-body');
          const eyes = el.querySelector('.mascot-eyes');
          const tail = el.querySelector('.mascot-tail');
          return [
            body ? getComputedStyle(body).animationName : '',
            eyes ? getComputedStyle(eyes).animationName : '',
            el.classList.contains('mascot--idle'),
            tail ? getComputedStyle(tail).animationName : '',
            el.querySelector('.mascot-ear-l') !== null && el.querySelector('.mascot-ear-r') !== null,
            el.querySelector('[class*="wing"]') === null,
          ];
        }),
      );
    expect(anims).toHaveLength(6);
    // The puppy: body breathes, eyes blink; tail wags where it is drawn, ears are there and nothing is a wing (T114).
    for (const [i, a] of anims.entries()) {
      expect(a.slice(0, 3)).toEqual(['mascot-breathe', 'mascot-blink', true]);
      expect(a[4], `ears of face ${String(i)}`).toBe(true);
      expect(a[5], `no wing in face ${String(i)}`).toBe(true);
    }
    expect(anims.some((a) => a[3] === 'mascot-wag')).toBe(true);
    const running = await page
      .locator('[data-section="mascot"] .mascot-body')
      .first()
      .evaluate((el) => el.getAnimations().some((a) => a.playState === 'running'));
    expect(running).toBe(true);
  });

  test('no horizontal scroll, no text overflow, no overlap with the mute button', async ({ page }, testInfo) => {
    await expectNoHorizontalScroll(page);
    const overflowing = await page
      .locator('.btn, .icon-btn, .grade-chip, .card, .panel-title, .showcase-title, .word, .mascot-name, .scoreboard, .card-badge, .reward-title, .info-card-label, .info-card-value, .info-card-note')
      .evaluateAll((els) =>
        els
          .filter((el) => el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)
          .map((el) => el.textContent),
      );
    expect(overflowing).toEqual([]);

    const mute = await page.getByTestId('mute-button').boundingBox();
    const header = page.locator('.showcase-header > *');
    for (const box of await header.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect))) {
      const overlaps =
        mute !== null &&
        box.left < mute.x + mute.width &&
        box.right > mute.x &&
        box.top < mute.y + mute.height &&
        box.bottom > mute.y;
      expect(overlaps).toBe(false);
    }
    await page.screenshot({ path: testInfo.outputPath('showcase.png'), fullPage: true, animations: 'disabled' });
  });
});

test.describe('tokens in use', () => {
  test('every clickable element is at least 56x56', async ({ page }) => {
    const small = await page
      .locator('button, a[href], input, select, textarea, [role="button"], [tabindex]:not([tabindex="-1"])')
      .evaluateAll((els) =>
        els
          .filter((el) => (el as HTMLElement).offsetParent !== null || getComputedStyle(el).position === 'fixed')
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { name: el.getAttribute('aria-label') ?? el.textContent, w: r.width, h: r.height };
          })
          .filter((b) => b.w < 55.5 || b.h < 55.5),
      );
    expect(small).toEqual([]);
  });

  test('buttons are pills and cards have 24px corners', async ({ page }) => {
    const buttons = await page.locator('.btn, .grade-chip').evaluateAll((els) =>
      els.map((el) => ({
        radius: Number.parseFloat(getComputedStyle(el).borderTopLeftRadius),
        half: el.getBoundingClientRect().height / 2,
      })),
    );
    expect(buttons.length).toBeGreaterThan(5);
    for (const b of buttons) {
      expect(b.radius).toBeGreaterThanOrEqual(b.half);
    }
    const cardRadii = await page
      .locator('.card, .panel')
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).borderTopLeftRadius));
    expect(new Set(cardRadii)).toEqual(new Set(['24px']));
  });

  test('grade theme switch applies [data-grade] tokens; corners stay 24px in every grade (3안)', async ({ page }) => {
    const pressScale = () =>
      page.evaluate(() => Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--press-scale')));
    await expect(page.locator('html')).toHaveAttribute('data-grade', '3-4');
    expect(await pressScale()).toBe(0.98);
    await page.getByRole('button', { name: '5~6학년' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-grade', '5-6');
    await expect(page.getByRole('button', { name: '5~6학년' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.card').first()).toHaveCSS('border-top-left-radius', '24px');
    expect(await pressScale()).toBe(0.99);
    await page.getByRole('button', { name: '1~2학년' }).click();
    await expect(page.locator('.card').first()).toHaveCSS('border-top-left-radius', '24px');
    expect(await pressScale()).toBe(0.96);
  });

  test('primary is mint with a 5px edge; secondary is flat with a 1.5px line', async ({ page }) => {
    const primary = page.getByRole('button', { name: '시작하기' });
    await expect(primary).toHaveCSS('background-color', MINT);
    await expect(primary).toHaveCSS('box-shadow', `${MINT_EDGE} 0px 5px 0px 0px`);
    const secondary = page.getByRole('button', { name: '다음에' });
    await expect(secondary).toHaveCSS('box-shadow', NO_SHADOW);
    await expect(secondary).toHaveCSS('border-top-width', await cardLineWidth(page));
    await expect(secondary).toHaveCSS('border-top-color', LINE);
    for (const name of ['다시 볼 단어', '건너뛰기', '잠겨 있어요']) {
      await expect(page.getByRole('button', { name })).toHaveCSS('box-shadow', NO_SHADOW);
    }
  });

  test('cards have a 1.5px line and no shadow; correct/retry borders are 2px', async ({ page }) => {
    const idle = page.getByRole('button', { name: /^apple/ });
    await expect(idle).toHaveCSS('border-top-width', await cardLineWidth(page));
    await expect(idle).toHaveCSS('border-top-color', LINE);
    await expect(idle).toHaveCSS('box-shadow', NO_SHADOW);
    const correct = page.getByRole('button', { name: /^dog/ });
    await expect(correct).toHaveCSS('border-top-width', '2px');
    await expect(correct).toHaveCSS('border-top-color', MINT_EDGE);
    await expect(page.getByRole('button', { name: /^sun/ })).toHaveCSS('border-top-width', '2px');
    const panelShadows = await page.locator('.panel').evaluateAll((els) => els.map((e) => getComputedStyle(e).boxShadow));
    for (const shadow of panelShadows) expect(shadow).toMatch(NO_SHADOW);
  });

  test('icon buttons: 56x56, 16px corners, named, hand-drawn SVG with 2px stroke', async ({ page }) => {
    const section = page.locator('[data-section="icon-buttons"]');
    for (const name of ICON_LABELS) {
      await expect(section.getByRole('button', { name, exact: true })).toBeVisible();
    }
    const info = await section.locator('.icon-btn').evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        const svg = el.querySelector('svg');
        return {
          w: Math.round(r.width),
          h: Math.round(r.height),
          radius: getComputedStyle(el).borderTopLeftRadius,
          border: getComputedStyle(el).borderTopWidth,
          shadow: getComputedStyle(el).boxShadow,
          label: el.getAttribute('aria-label'),
          stroke: svg ? getComputedStyle(svg).strokeWidth : '',
          hidden: el.querySelector('.icon')?.getAttribute('aria-hidden'),
          text: el.textContent.trim(),
        };
      }),
    );
    expect(info).toHaveLength(ICON_LABELS.length);
    const line = await cardLineWidth(page);
    for (const i of info) {
      expect(i).toMatchObject({ w: 56, h: 56, radius: '16px', border: line, stroke: '2px', hidden: 'true', text: '' });
      expect(i.shadow).toMatch(NO_SHADOW);
      expect(i.label).toBeTruthy();
    }
    await expect(section.getByRole('button', { name: '잠김' })).toBeDisabled();
  });

  test('info card is navy with white text, no border, 24px corners and a mint progress bar', async ({ page }) => {
    const card = page.getByTestId('info-card').first();
    await expect(card).toHaveCSS('background-color', NAVY);
    await expect(card).toHaveCSS('color', 'rgb(255, 255, 255)');
    await expect(card).toHaveCSS('border-top-width', '0px');
    await expect(card).toHaveCSS('border-top-left-radius', '24px');
    await expect(card).toHaveCSS('box-shadow', NO_SHADOW);
    const bar = card.getByRole('progressbar', { name: '다음 레벨까지' });
    await expect(bar).toHaveAttribute('aria-valuenow', '60');
    await expect(bar.locator('.progress-fill')).toHaveCSS('background-color', MINT);
    await expect(page.getByTestId('info-card')).toHaveCount(2);
  });
});

test.describe('interactions', () => {
  test('a pressed button shrinks, then springs back on release', async ({ page }) => {
    const button = page.getByRole('button', { name: '시작하기' });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    if (!box) throw new Error('button not visible');
    const release = await touchHold(page, box);
    await expect(button).toHaveAttribute('data-pressed', 'true');
    await expect.poll(() => scaleOf(page, '.btn--primary')).toBeCloseTo(0.98, 3);
    await expect.poll(() => translateYOf(page, '.btn--primary')).toBeCloseTo(3, 1);
    await expect(button).toHaveCSS('box-shadow', `${MINT_EDGE} 0px 2px 0px 0px`);
    await release();
    await expect(button).not.toHaveAttribute('data-pressed', 'true');
    await expect.poll(() => scaleOf(page, '.btn--primary')).toBeCloseTo(1, 2);
    await expect.poll(() => translateYOf(page, '.btn--primary')).toBeCloseTo(0, 1);
    await expect(page.getByTestId('press-count')).toHaveText('1');
  });

  test('a pressed secondary button only squishes (no sinking)', async ({ page }) => {
    const button = page.getByRole('button', { name: '다음에' });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    if (!box) throw new Error('button not visible');
    const release = await touchHold(page, box);
    await expect(button).toHaveAttribute('data-pressed', 'true');
    await expect.poll(() => scaleOf(page, '.btn--secondary')).toBeCloseTo(0.98, 3);
    expect(await translateYOf(page, '.btn--secondary')).toBeCloseTo(0, 1);
    await release();
    await expect.poll(() => scaleOf(page, '.btn--secondary')).toBeCloseTo(1, 2);
    await expect(page.getByTestId('press-count')).toHaveText('1');
  });

  test('a pressed icon button squishes, springs back and acts', async ({ page }) => {
    const button = page.getByRole('button', { name: '힌트' });
    await button.scrollIntoViewIfNeeded();
    const box = await button.boundingBox();
    if (!box) throw new Error('button not visible');
    const release = await touchHold(page, box);
    await expect(button).toHaveAttribute('data-pressed', 'true');
    await expect.poll(() => button.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)).toBeCloseTo(0.98, 3);
    await release();
    await expect.poll(() => button.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).a)).toBeCloseTo(1, 2);
    await expect(page.getByTestId('last-icon')).toHaveText('힌트');
    await expect.poll(() => oscillatorCount(page)).toBeGreaterThan(0);
  });

  test('disabled button ignores clicks and looks different', async ({ page }) => {
    const disabled = page.getByRole('button', { name: '잠겨 있어요' });
    await expect(disabled).toBeDisabled();
    await disabled.click({ force: true });
    await expect(page.getByTestId('press-count')).toHaveText('0');
    await expect(disabled).not.toHaveAttribute('data-pressed', 'true');
    const primaryBg = await page.getByRole('button', { name: '시작하기' }).evaluate((e) => getComputedStyle(e).backgroundColor);
    const disabledBg = await disabled.evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(disabledBg).not.toBe(primaryBg);
    await expect(disabled).toHaveCSS('cursor', 'not-allowed');
  });

  test('cards: correct pops with a check, retry sways gently without red or X', async ({ page }) => {
    const correct = page.getByRole('button', { name: /^dog/ });
    const retry = page.getByRole('button', { name: /^sun/ });
    await expect(correct.getByText('정답!')).toBeVisible();
    await expect(retry.getByText('다시 해볼까?')).toBeVisible();
    await expect(retry).toHaveCSS('border-top-color', 'rgb(130, 103, 214)');
    await expect(retry).not.toContainText(/[X×✕✖❌]/);

    await retry.click();
    const swaying = await retry.evaluate((el) =>
      el.getAnimations().some((a) => JSON.stringify((a.effect as KeyframeEffect).getKeyframes()).includes('translateX')),
    );
    expect(swaying).toBe(true);
  });

  test('earning a star shows the star effect and raises the score', async ({ page }) => {
    await expect(page.getByTestId('star-score')).toHaveText('0');
    await page.getByRole('button', { name: '별 받기' }).click();
    await expect(page.getByTestId('flying-star')).toBeVisible();
    await expect(page.getByTestId('star-score')).toHaveText('1');
    await expect(page.getByTestId('flying-star')).toHaveCount(0);
    await expect(page.getByRole('list', { name: '별 5개 중 1개 모음' })).toBeVisible();
  });

  test('progress bar updates aria-valuenow and fill length', async ({ page }) => {
    const bar = page.getByRole('progressbar', { name: '학습 진행' });
    await expect(bar).toHaveAttribute('aria-valuenow', '20');
    const visibleFill = () =>
      page.evaluate(() => {
        const track = document.querySelector('[data-section="progress"] .progress')?.getBoundingClientRect();
        const fill = document.querySelector('[data-section="progress"] .progress-fill')?.getBoundingClientRect();
        return track && fill ? Math.max(0, Math.min(fill.right, track.right) - track.left) / track.width : -1;
      });
    await expect.poll(visibleFill).toBeCloseTo(0.2, 1);
    await page.getByRole('button', { name: '20% 올리기' }).click();
    await expect(bar).toHaveAttribute('aria-valuenow', '40');
    await expect.poll(visibleFill).toBeCloseTo(0.4, 1);
    for (let i = 0; i < 4; i += 1) {
      await page.getByRole('button', { name: '20% 올리기' }).click();
    }
    await expect(bar).toHaveAttribute('aria-valuenow', '100');
    await expect.poll(visibleFill).toBeCloseTo(1, 1);
  });

  test('reward popup closes immediately on tap', async ({ page }) => {
    await page.getByRole('button', { name: '보상 팝업 열기' }).click();
    const dialog = page.getByRole('dialog', { name: '참 잘했어요!' });
    await expect(dialog).toBeVisible();
    await expect(page.getByTestId('confetti').locator('.confetti-piece')).toHaveCount(12);
    await page.getByRole('button', { name: '탭하면 닫혀요' }).click();
    await expect(dialog).toBeHidden({ timeout: 400 });
    await expect(page.getByRole('button', { name: '보상 팝업 열기' })).toBeFocused();
  });

  test('reward popup closes by itself within 2 seconds', async ({ page }) => {
    await page.getByRole('button', { name: '보상 팝업 열기' }).click();
    const dialog = page.getByRole('dialog', { name: '참 잘했어요!' });
    await expect(dialog).toBeVisible();
    const opened = Date.now();
    await expect(dialog).toBeHidden({ timeout: 2000 });
    const elapsed = Date.now() - opened;
    expect(elapsed).toBeGreaterThan(1000);
    expect(elapsed).toBeLessThan(2000);
  });
});

test.describe('mute', () => {
  test('stays in view while scrolling and above the reward popup', async ({ page }) => {
    const mute = page.getByTestId('mute-button');
    await expect(mute).toBeInViewport({ ratio: 1 });
    await expect(mute).toHaveClass(/icon-btn--circle/);
    const size = await mute.boundingBox();
    expect([Math.round(size?.width ?? 0), Math.round(size?.height ?? 0)]).toEqual([56, 56]);
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
    });
    await expect(mute).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight / 2);
    });
    await expect(mute).toBeInViewport({ ratio: 1 });

    await page.getByRole('button', { name: '보상 팝업 열기' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    const onTop = await mute.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
    });
    expect(onTop).toBe(true);
  });

  test('sound plays while unmuted (control for the muted test)', async ({ page }) => {
    await page.getByRole('button', { name: '별 받기' }).click();
    await expect.poll(() => oscillatorCount(page)).toBeGreaterThan(0);
  });

  test('mute persists across reload and silences every effect', async ({ page }) => {
    const mute = page.getByTestId('mute-button');
    await expect(mute).toHaveAccessibleName('음소거');
    await expect(mute).toHaveAttribute('aria-pressed', 'false');
    await mute.click();
    await expect(mute).toHaveAccessibleName('음소거');
    await expect(mute).toHaveAttribute('aria-pressed', 'true');

    await page.reload();
    await waitForEntrance(page);
    await expect(mute).toHaveAccessibleName('음소거');
    await expect(mute).toHaveAttribute('aria-pressed', 'true');

    await page.getByRole('button', { name: '시작하기' }).click();
    await page.getByRole('button', { name: '별 받기' }).click();
    await page.getByRole('button', { name: /^dog/ }).click();
    await page.getByRole('button', { name: /^sun/ }).click();
    await page.getByRole('button', { name: '보상 팝업 열기' }).click();
    await page.getByRole('button', { name: '탭하면 닫혀요' }).click();
    await page.waitForTimeout(300);
    expect(await oscillatorCount(page)).toBe(0);

    await mute.click();
    await expect(mute).toHaveAccessibleName('음소거');
    await expect(mute).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => oscillatorCount(page)).toBeGreaterThan(0);
  });
});

test.describe('accessibility', () => {
  test('Tab reaches every control with a visible focus ring', async ({ page }) => {
    const expected = await page
      .locator('button:not([disabled]), a[href], input, [tabindex]:not([tabindex="-1"])')
      .count();
    const seen = new Set<string>();
    for (let i = 0; i < expected + 2; i += 1) {
      await page.keyboard.press('Tab');
      const info = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return null;
        const s = getComputedStyle(el);
        return {
          id: `${el.tagName}:${el.getAttribute('aria-label') ?? el.textContent}`,
          outline: s.outlineStyle,
          width: Number.parseFloat(s.outlineWidth),
        };
      });
      if (!info) continue;
      expect(info.outline, info.id).toBe('solid');
      expect(info.width, info.id).toBeGreaterThanOrEqual(3);
      seen.add(info.id);
    }
    expect(seen.size).toBe(expected);
  });

  test('axe: no critical or serious violations (default and 5-6 theme)', async ({ page }) => {
    await expectNoSeriousA11yViolations(page);
    await page.getByRole('button', { name: '5~6학년' }).click();
    await expectNoSeriousA11yViolations(page);
  });
});

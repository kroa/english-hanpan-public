import { readFileSync, readdirSync } from 'node:fs';
import { webcrypto } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';

/** Helpers for the first-game E2E specs (T10·T12·T15). */

export const PROFILE_KEY = 'hanpan:v1:profile';
export const PROFILE_ID = 'e2e-1';
export const progressKey = `hanpan:v1:progress:${PROFILE_ID}`;
export const usageKey = `hanpan:v1:usage:${PROFILE_ID}`;
/** 2026-11-22 12:00 KST. */
export const NOON = new Date('2026-11-22T03:00:00Z');

const dataDir = new URL('../src/data/packs/', import.meta.url);
const EMOJI = new Map<string, string>();
// Every pack: a round can borrow picture words of other packs of the same grade (short packs like g5-jobs).
for (const file of readdirSync(dataDir).filter((f) => f.endsWith('.json'))) {
  const pack = JSON.parse(readFileSync(new URL(file, dataDir), 'utf8')) as {
    words: { word: string; emoji?: string }[];
  };
  for (const w of pack.words) if (w.emoji) EMOJI.set(w.word, w.emoji);
}

type Band = '1-2' | '3-4' | '5-6';
/** Screen mood group -> the grade the setup buttons save until T87 (the upper grade of the group). */
const UPPER_GRADE: Record<Band, 2 | 4 | 6> = { '1-2': 2, '3-4': 4, '5-6': 6 };

/** Saved profile, storage v2. A band picks that group's upper grade; a number 1~6 is used as is. */
export function profileJson(grade: Band | 1 | 2 | 3 | 4 | 5 | 6, nickname = '콩이'): string {
  const value = typeof grade === 'number' ? grade : UPPER_GRADE[grade];
  return JSON.stringify({ v: 2, profile: { id: PROFILE_ID, nickname, grade: value, createdAt: '2026-11-22T00:00:00.000Z' } });
}

/** Saved profile as an older app wrote it (storage v1, a band). Only for the migration checks. */
export function profileJsonV1(band: string, nickname = '콩이'): string {
  return JSON.stringify({ v: 1, profile: { id: PROFILE_ID, nickname, grade: band, createdAt: '2026-11-22T00:00:00.000Z' } });
}

/** Seeds device storage once (reloads keep what the app wrote). */
export async function seed(page: Page, entries: Record<string, string>): Promise<void> {
  await page.addInitScript((data) => {
    if (sessionStorage.getItem('e2e-seeded')) return;
    sessionStorage.setItem('e2e-seeded', '1');
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, entries);
}

/**
 * Replaces speechSynthesis with a recorder (headless Chromium has no voices).
 * - 'ok': like a real engine, fires start, then end 250ms later (a real word takes longer than 150ms).
 * - 'missing': removes speechSynthesis entirely (C9).
 * - 'silent': Brave-like (Galaxy Fold4 bug): getVoices() stays empty and speak() fires no event at all.
 * - 'no-english': the phone's TTS engine only has a Korean voice.
 * - 'korean-pc': Korean Windows + Chrome: Heami (ko-KR) is the default, the only English voices are network
 *   "Google" voices, and Google US English ends in 8ms without starting; Google UK English works.
 * - 'brave-pc': Brave desktop (navigator.brave) with the same list, but no English voice ever starts.
 */
export type FakeSpeechMode = 'ok' | 'missing' | 'silent' | 'no-english' | 'korean-pc' | 'brave-pc';
export async function fakeSpeech(page: Page, mode: FakeSpeechMode = 'ok'): Promise<void> {
  await page.addInitScript((m) => {
    const w = window as unknown as { __spoken: { text: string; rate: number; voice: string | null }[] };
    w.__spoken = [];
    if (m === 'brave-pc') {
      Object.defineProperty(navigator, 'brave', { configurable: true, value: { isBrave: () => Promise.resolve(true) } });
    }
    if (m === 'missing') {
      Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: undefined });
      return;
    }
    const voices =
      m === 'silent'
        ? []
        : m === 'no-english'
          ? [{ lang: 'ko_KR', name: 'Samsung Korean', localService: true, default: true, voiceURI: 'ko' }]
          : m === 'korean-pc' || m === 'brave-pc'
            ? [
                { lang: 'ko-KR', name: 'Microsoft Heami - Korean (Korean)', localService: true, default: true, voiceURI: 'heami' },
                { lang: 'en-US', name: 'Google US English', localService: false, default: false, voiceURI: 'gus' },
                { lang: 'en-GB', name: 'Google UK English Female', localService: false, default: false, voiceURI: 'guk' },
              ]
            : [{ lang: 'en-US', name: 'Fake', localService: true, default: true, voiceURI: 'fake' }];
    let speaking = false;
    const fake = {
      get speaking() {
        return speaking;
      },
      pending: false,
      paused: false,
      resume: () => undefined,
      getVoices: () => voices,
      speak: (u: {
        text: string;
        rate: number;
        volume?: number;
        voice: { name: string } | null;
        onstart: (() => void) | null;
        onend: (() => void) | null;
      }) => {
        if (u.volume === 0) return; // the inaudible engine warm-up is not a word
        w.__spoken.push({ text: u.text, rate: u.rate, voice: u.voice?.name ?? null });
        if (m === 'silent') return;
        if (m === 'brave-pc' && u.voice) return; // listed but silent: no event at all
        if (m === 'korean-pc' && u.voice?.name === 'Google US English') {
          setTimeout(() => u.onend?.(), 8); // network voice fails: end without start
          return;
        }
        speaking = true;
        setTimeout(() => u.onstart?.(), 0);
        setTimeout(() => {
          speaking = false;
          u.onend?.();
        }, 250);
      },
      cancel: () => {
        speaking = false;
      },
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    };
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: fake });
    // The real utterance only accepts real SpeechSynthesisVoice objects.
    class FakeUtterance {
      lang = '';
      rate = 1;
      voice: unknown = null;
      onstart: (() => void) | null = null;
      onend: (() => void) | null = null;
      onerror: ((e: { error?: string }) => void) | null = null;
      constructor(readonly text: string) {}
    }
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { configurable: true, value: FakeUtterance });
  }, mode);
}

export async function spoken(page: Page): Promise<{ text: string; rate: number; voice: string | null }[]> {
  return page.evaluate(
    () => (window as unknown as { __spoken: { text: string; rate: number; voice: string | null }[] }).__spoken,
  );
}

/** Every request to /api is recorded; the whole flow must make none. */
export function trackApi(page: Page): string[] {
  const calls: string[] = [];
  page.on('request', (req) => {
    if (new URL(req.url()).pathname.startsWith('/api')) calls.push(req.url());
  });
  return calls;
}

export const listen = (page: Page) => page.getByTestId('listen-screen');

export async function startRound(page: Page): Promise<void> {
  await page.getByTestId('start-round').click();
  await expect(listen(page)).toHaveAttribute('data-phase', 'asking');
}

/** The word of the current question: last spoken word, or the word slot in reading mode. */
export async function currentWord(page: Page): Promise<string> {
  if ((await listen(page).getAttribute('data-reading')) === 'true') {
    // wait for the previous word to finish leaving the slot
    await expect(page.locator('.word-slot-word')).toHaveCount(1);
    return (await page.locator('.word-slot-word').innerText()).trim();
  }
  const said = await spoken(page);
  const last = said.at(-1);
  if (!last) throw new Error('nothing spoken yet');
  return last.text;
}

export async function answerCard(page: Page) {
  const emoji = EMOJI.get(await currentWord(page));
  if (!emoji) throw new Error('unknown word');
  return page.getByTestId('choice').filter({ hasText: emoji });
}

/** A not-yet-tapped wrong card, pinned by position (its state changes after the tap). */
export async function wrongCard(page: Page) {
  const emoji = EMOJI.get(await currentWord(page)) ?? '';
  const cards = page.getByTestId('choice');
  const count = await cards.count();
  for (let i = 0; i < count; i++) {
    const card = cards.nth(i);
    if ((await card.getAttribute('data-state')) === 'idle' && (await card.innerText()).trim() !== emoji) return card;
  }
  throw new Error('no wrong card left');
}

/** "오늘의 한 판" breathes (scale 1↔1.02) so it is never "stable" for Playwright: tap it like a finger would. */
export async function tapToday(page: Page): Promise<void> {
  const button = page.getByTestId('today-button');
  await expect(button).toBeVisible();
  await button.click({ force: true });
}

export type Step = 'right' | 'second' | 'reveal';

/**
 * New stickers (T16) open an overlay on the result screen after the streak chip (1600ms) and wait for a tap.
 * Closes it with Esc (the result then shows its final state) so the result buttons can be used. No-op without stickers.
 */
export async function closeStickerReward(page: Page): Promise<void> {
  const result = page.getByTestId('result-screen');
  if (Number((await result.getAttribute('data-stickers')) ?? '0') > 0) {
    const overlay = page.getByTestId('sticker-reward');
    await expect(overlay).toBeVisible({ timeout: 5000 });
    await page.keyboard.press('Escape');
    await expect(overlay).toHaveCount(0);
    await expect(result).toHaveAttribute('data-sticker-stage', 'closed');
  }
  await closeItemCard(page);
  await closeBoxDialog(page);
}

/**
 * New decor items (T121 D6) come as one card after the sticker show and before the box, and wait for a tap. Esc ("나중에")
 * leaves the items saved with their "new" dots. No-op when the round unlocked nothing.
 */
export async function closeItemCard(page: Page): Promise<void> {
  const result = page.getByTestId('result-screen');
  const stage = await result.getAttribute('data-item-stage');
  if (stage === null || stage === 'closed') return;
  const card = page.getByTestId('item-card');
  await expect(card).toBeVisible({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await expect(card).toHaveCount(0);
  await expect(result).toHaveAttribute('data-item-stage', 'closed');
}

/**
 * New boxes (T112) arrive in a dialog after the stars and the sticker show. "나중에" leaves them on the home shelf, so the
 * result's buttons can be used. No-op when the round made no box.
 */
export async function closeBoxDialog(page: Page): Promise<void> {
  await closeItemCard(page); // the box waits for a new-item card (T121 D6)
  const result = page.getByTestId('result-screen');
  const stage = await result.getAttribute('data-box-stage');
  if (stage === null || stage === 'done') return;
  const dialog = page.getByTestId('box-dialog');
  await expect(dialog).toBeVisible({ timeout: 8000 });
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  await expect(result).toHaveAttribute('data-box-stage', 'done');
}

/**
 * Plays the round with one step per question and waits for the result screen.
 * `stickers: 'close'` (default) also closes a new-sticker overlay and a box dialog; 'keep' leaves the result untouched (timing tests).
 */
export async function playRound(
  page: Page,
  plan: readonly Step[],
  from = 0,
  { stickers = 'close', waitResult = true }: { stickers?: 'close' | 'keep'; waitResult?: boolean } = {},
): Promise<void> {
  for (const [j, step] of plan.entries()) {
    const i = from + j;
    await expect(listen(page)).toHaveAttribute('data-phase', 'asking');
    await expect(page.locator(`[data-dot="${i}"]`)).toHaveAttribute('data-status', 'current');
    if (step !== 'right') await (await wrongCard(page)).click();
    if (step === 'reveal') await (await wrongCard(page)).click();
    else await (await answerCard(page)).click();
    if (j < plan.length - 1) {
      await expect(page.locator(`[data-dot="${i + 1}"]`)).toHaveAttribute('data-status', 'current', { timeout: 5000 });
    }
  }
  // A perfect round shows "다 맞았어요!" first (1.6s) and the result opens after it; `waitResult: false` stops before that.
  if (!waitResult) return;
  await expect(page.getByTestId('result-screen')).toBeVisible({ timeout: 8000 });
  if (stickers === 'close') await closeStickerReward(page);
}

export async function stored<T>(page: Page, key: string): Promise<T | null> {
  return page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null') as unknown, key) as Promise<T | null>;
}

/**
 * Waits until an element and its ancestors are fully shown (opacity 1, no transform) and no finite animation
 * runs inside it. axe reads colors mid-fade otherwise (a half-transparent scrim or bubble fails contrast).
 */
export async function waitForSettled(locator: Locator): Promise<void> {
  await expect
    .poll(() =>
      locator.evaluate((el) => {
        for (let n: Element | null = el; n; n = n.parentElement) {
          const s = getComputedStyle(n);
          if (s.opacity !== '1') return false;
          if (s.transform !== 'none' && s.transform !== 'matrix(1, 0, 0, 1, 0, 0)') return false;
        }
        return el
          .getAnimations({ subtree: true })
          .every((a) => a.playState !== 'running' || a.effect?.getTiming().iterations === Infinity);
      }),
    )
    .toBe(true);
}

/* ---------- parent corner (ADR 0015): password helpers ---------- */

export const PARENT_KEY = 'hanpan:v1:parent';
/** A password the specs use (not an "easy" one, so no hint shows). */
export const PIN = '4826';

/** Taps the digits on the number pad (the sheet or the setup step). */
export async function tapDigits(page: Page, digits: string): Promise<void> {
  for (const d of digits) await page.getByRole('group', { name: '숫자 키패드' }).getByRole('button', { name: d, exact: true }).click();
}

/** The password step at the end of first-run setup: the same 4 digits twice, then "확인" each time. */
export async function finishPinSetup(page: Page, pin = PIN): Promise<void> {
  const setup = page.getByTestId('pin-setup');
  await expect(setup).toBeVisible();
  await waitForSettled(setup);
  await tapDigits(page, pin);
  await page.getByTestId('pin-setup-next').click();
  await expect(setup).toHaveAttribute('data-stage', 'confirm');
  await tapDigits(page, pin);
  await page.getByTestId('pin-setup-next').click();
}

/** Stored parent record for seeding, hashed exactly like the app does (PBKDF2-SHA-256, 100,000 rounds). */
export async function parentJson(pin = PIN, extra: Record<string, unknown> = {}): Promise<string> {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100_000 }, key, 256);
  const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return JSON.stringify({
    v: 1,
    pin: { salt: hex(salt), hash: hex(new Uint8Array(bits)), iterations: 100_000, setOn: '2026-11-20' },
    ...extra,
  });
}

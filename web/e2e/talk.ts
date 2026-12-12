import { readFileSync } from 'node:fs';
import type { Locator, Page } from '@playwright/test';
import { expect } from './fixtures';
import { waitForSettled } from './game';

/** Helpers for the conversation (몽글과 상황 대화) E2E specs. Answers come from the real scene file. */

interface SceneFile {
  turns: { id: string; mongle: { en: string; ko: string }; answer: { line: { en: string; ko: string }; reply: { en: string } }; wrong: { line: { en: string } }[] }[];
}
export type Scene = SceneFile;
export const loadScene = (id: string): Scene =>
  JSON.parse(readFileSync(new URL(`../src/data/talk/scenes/${id}.json`, import.meta.url), 'utf8')) as Scene;
export const SCENE = loadScene('g3-hello');
export const KO_LINES = SCENE.turns.flatMap((t) => [t.mongle.ko, t.answer.line.ko]);

export const talk = (page: Page) => page.getByTestId('talk-screen');

export async function openTalk(page: Page): Promise<void> {
  await page.goto('/home');
  await page.getByTestId('talk-entry').click();
  await expect(page).toHaveURL(/\/talk\/g3-hello$/);
  await expect(talk(page)).toHaveAttribute('data-phase', 'intro');
}

/** Waits until the turn's choices are on screen and their entrance has finished. */
export async function choicesReady(page: Page, turnIndex: number, scene: Scene = SCENE): Promise<void> {
  const turn = scene.turns[turnIndex];
  if (!turn) throw new Error('no such turn');
  await expect(talk(page)).toHaveAttribute('data-turn', turn.id);
  await expect(talk(page)).toHaveAttribute('data-phase', 'turn');
  await expect(talk(page)).toHaveAttribute('data-choices', 'shown');
  await waitForSettled(page.getByTestId('talk-choice').last());
}

export const choiceByText = (page: Page, text: string) => page.getByTestId('talk-choice').filter({ hasText: text });

export async function answer(page: Page, turnIndex: number, scene: Scene = SCENE): Promise<void> {
  const turn = scene.turns[turnIndex];
  if (!turn) throw new Error('no such turn');
  await choiceByText(page, turn.answer.line.en).click();
}

export async function wrong(page: Page, turnIndex: number, which = 0, scene: Scene = SCENE): Promise<void> {
  const w = scene.turns[turnIndex]?.wrong[which];
  if (!w) throw new Error('no such wrong choice');
  await choiceByText(page, w.line.en).click();
}

/** After a right answer: waits for the next turn (or practice) to be ready. */
export async function waitNext(page: Page, turnIndex: number, scene: Scene = SCENE): Promise<void> {
  if (turnIndex + 1 < scene.turns.length) await choicesReady(page, turnIndex + 1, scene);
  else await expect(talk(page)).toHaveAttribute('data-phase', 'practice', { timeout: 8000 });
}

export async function practise(page: Page, plan: readonly ('done' | 'skip')[]): Promise<void> {
  for (const [i, step] of plan.entries()) {
    await expect(page.getByTestId('practice')).toHaveAttribute('data-index', String(i));
    await page.getByTestId(step === 'done' ? 'practice-done' : 'practice-skip').click();
  }
  await expect(page.getByTestId('talk-result')).toBeVisible({ timeout: 5000 });
}

/**
 * A device without a microphone (no MediaRecorder): the practice screen is the plain "했어요" flow.
 * The talk specs below test that flow; recording has its own spec (voice.spec.ts).
 */
export async function noMicrophone(page: Page): Promise<void> {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'MediaRecorder', { configurable: true, value: undefined });
  });
}

/** Every element is fully inside the viewport and the document does not scroll. */
export async function expectFits(page: Page, items: readonly Locator[], what: string): Promise<void> {
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  for (const [i, item] of items.entries()) {
    const count = await item.count();
    expect(count, `${what} #${i} exists`).toBeGreaterThan(0);
    for (let n = 0; n < count; n++) {
      const box = await item.nth(n).boundingBox();
      expect(box, `${what} #${i}.${n} has a box`).not.toBeNull();
      if (!box) return;
      expect(box.y, `${what} #${i}.${n} top`).toBeGreaterThanOrEqual(-0.5);
      expect(box.x, `${what} #${i}.${n} left`).toBeGreaterThanOrEqual(-0.5);
      expect(box.y + box.height, `${what} #${i}.${n} bottom (${width}x${height})`).toBeLessThanOrEqual(height + 0.5);
      expect(box.x + box.width, `${what} #${i}.${n} right`).toBeLessThanOrEqual(width + 0.5);
    }
  }
  const { scroll, inner } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollHeight,
    inner: window.innerHeight,
  }));
  expect(scroll, `${what}: document scroll height (${width}x${height})`).toBeLessThanOrEqual(inner);
  expect(await page.evaluate(() => window.scrollY), `${what}: scrollY`).toBe(0);
}

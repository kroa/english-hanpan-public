import { mkdirSync, readFileSync } from 'node:fs';
import { expect, test } from './fixtures';

/**
 * T121 wear fit check: all six Mongle faces with three outfits each, drawn from the real SVG files with the same
 * slot insertion as lib/mascotWear.ts. Written to CLOSET_SHOTS_DIR (default docs/design/screens-t121).
 */
const out = process.env.CLOSET_SHOTS_DIR ?? new URL('../../docs/design/screens-t121/', import.meta.url).pathname;
const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const FACES = ['default', 'happy', 'surprised', 'sleep', 'retry', 'think'] as const;
const OUTFITS: readonly Record<string, string>[] = [
  { head: 'head-party', face: 'face-round', neck: 'neck-bowtie', hand: 'hand-balloon' },
  { head: 'head-space', face: 'face-star', neck: 'neck-cape', hand: 'hand-mic' },
  { head: 'head-straw', face: 'face-sun', neck: 'neck-scarf', hand: 'hand-flag' },
];

const inner = (svg: string) =>
  svg
    .replace(/^[\s\S]*?<svg\b[^>]*>/, '')
    .replace(/<\/svg>[\s\S]*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/\sid="[^"]*"/g, '')
    .trim();

function dressed(face: string, outfit: Record<string, string>): string {
  let svg = read(`../src/assets/mascot/${face}.svg`).replace(/\sid="[^"]*"/g, '');
  for (const [slot, id] of Object.entries(outfit)) {
    const piece = inner(read(`../src/assets/mascot/wear/${id}.svg`));
    svg = svg.replace(`<g class="mascot-slot-${slot}"></g>`, () => `<g class="mascot-slot-${slot}">${piece}</g>`);
  }
  return svg;
}

test('wear fit sheet: 6 faces x 3 outfits', async ({ page }) => {
  mkdirSync(out, { recursive: true });
  const css = read('../src/components/Mascot.css');
  const rows = OUTFITS.map(
    (outfit) =>
      `<div class="row">${FACES.map((f) => `<span class="mascot mascot--${f} mascot--neck-worn" data-face="${f}">${dressed(f, outfit)}</span>`).join('')}</div>`,
  ).join('');
  await page.setViewportSize({ width: 1200, height: 640 });
  await page.setContent(
    `<style>${css}body{margin:0;background:#e3eef6}.row{display:flex}.mascot{width:200px;height:200px}</style>${rows}`,
  );
  await expect(page.locator('.mascot')).toHaveCount(18);
  await page.screenshot({ path: `${out}/wear-fit-expressions.png`, animations: 'disabled' });
});

/**
 * Dressing Mongle (ADR 0014 5절). Pure string composition: the expression SVGs carry four empty slot groups
 * (`<g class="mascot-slot-head"></g>` ...) and the worn item's drawing goes inside its slot.
 */
import type { WearSlot } from '../data/decorSchema';

export const WEAR_SLOT_ORDER: readonly WearSlot[] = ['neck', 'face', 'head', 'hand'];

/** The drawing of an item file without its outer `<svg>`, `<title>` and ids (ids would repeat when several mascots are inlined). */
export function wearInner(svg: string): string {
  return svg
    .replace(/^[\s\S]*?<svg\b[^>]*>/, '')
    .replace(/<\/svg>[\s\S]*$/, '')
    .replace(/<title>[\s\S]*?<\/title>/, '')
    .replace(/\sid="[^"]*"/g, '')
    .trim();
}

/** Puts each piece into its slot group. A slot the base does not have, or a missing piece, leaves the base as it is. */
export function composeMascotSvg(base: string, pieces: Readonly<Partial<Record<WearSlot, string>>>): string {
  let out = base;
  for (const slot of WEAR_SLOT_ORDER) {
    const piece = pieces[slot];
    if (piece === undefined || piece === '') continue;
    out = out.replace(`<g class="mascot-slot-${slot}"></g>`, () => `<g class="mascot-slot-${slot}">${piece}</g>`);
  }
  return out;
}

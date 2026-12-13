/** Bundled companion data (ADR 0023). Elementary bands get empty lists: layer (a) of the three-layer hiding. */
import { isElementary, type AgeBand } from '../../lib/ageBand';
import itemsJson from './items.json';
import linesJson from './lines.json';
import type { CompanionItemDef, CompanionItemsJson, CompanionLine, CompanionLinesJson } from './companionSchema';

export const ALL_COMPANION_ITEMS: readonly CompanionItemDef[] = (itemsJson as unknown as CompanionItemsJson).items;
export const ALL_COMPANION_LINES: readonly CompanionLine[] = (linesJson as unknown as CompanionLinesJson).lines;

export function loadCompanionItems(band: AgeBand): readonly CompanionItemDef[] {
  return isElementary(band) ? [] : ALL_COMPANION_ITEMS;
}
export function loadCompanionLines(band: AgeBand): readonly CompanionLine[] {
  return isElementary(band) ? [] : ALL_COMPANION_LINES;
}

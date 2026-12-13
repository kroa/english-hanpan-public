/**
 * Companion dog items and lines: types and validators (ADR 0023 2절, 4-1 lines). Shape and rules only; the data files are
 * checked by companionData.test.ts in CI, so a rule is never loosened to make data pass.
 */
import { COMPANION_LEVELS } from '../../lib/level';

export type PalSlot = 'head' | 'neck' | 'hand';
export const PAL_SLOTS: readonly PalSlot[] = ['head', 'neck', 'hand'];
/** Stored `progress.outfit` keys for the three companion slots. */
export type PalOutfitKey = 'palHead' | 'palNeck' | 'palHand';
export const PAL_OUTFIT_KEYS: readonly PalOutfitKey[] = ['palHead', 'palNeck', 'palHand'];
export const palOutfitKey = (slot: PalSlot): PalOutfitKey => (slot === 'head' ? 'palHead' : slot === 'neck' ? 'palNeck' : 'palHand');

/** Reserved marker id for the daily visit; never a catalog item. */
export const VISIT_MARKER = 'pal-visit';
export const PAL_ID_PATTERN = /^pal-[a-z0-9-]{1,28}$/;
export const COMPANION_ITEMS_MAX = 16;

export interface CompanionItemDef {
  readonly id: string;
  readonly name: string;
  readonly kind: 'wear' | 'furniture' | 'wall';
  readonly slot?: PalSlot;
  readonly unlockLevel: number;
  readonly emoji: string;
  readonly svg?: string;
}
export interface CompanionItemsJson {
  readonly version: 1;
  readonly items: readonly CompanionItemDef[];
}

const ROMANCE_WORDS = ['여자'+'친구', '남자친구', '연애', '하트', '사랑', '신혼'];
const LEVELS: readonly number[] = Object.values(COMPANION_LEVELS);

/** Returns one message per broken rule; empty means valid. `decorIds` are the ids of decorItems.json. */
export function validateCompanionItems(json: CompanionItemsJson, decorIds: readonly string[]): string[] {
  const errors: string[] = [];
  if ((json.version as number) !== 1) errors.push('version must be 1');
  if (json.items.length > COMPANION_ITEMS_MAX) errors.push(`more than ${String(COMPANION_ITEMS_MAX)} items`);
  const seen = new Set<string>();
  json.items.forEach((item, i) => {
    const at = `items[${String(i)}] ${item.id}`;
    if (!PAL_ID_PATTERN.test(item.id)) errors.push(`${at}: id must match ${String(PAL_ID_PATTERN)}`);
    if (item.id === VISIT_MARKER) errors.push(`${at}: ${VISIT_MARKER} is a reserved marker`);
    if (seen.has(item.id)) errors.push(`${at}: duplicate id`);
    seen.add(item.id);
    if (decorIds.includes(item.id)) errors.push(`${at}: id also in decorItems.json`);
    if (!LEVELS.includes(item.unlockLevel)) errors.push(`${at}: unlockLevel ${String(item.unlockLevel)} is not a COMPANION_LEVELS value`);
    if (item.kind === 'wear') {
      if (item.slot === undefined || !PAL_SLOTS.includes(item.slot)) errors.push(`${at}: wear needs slot head|neck|hand`);
    } else if (item.slot !== undefined) errors.push(`${at}: only wear has a slot`);
    if (item.emoji.length === 0) errors.push(`${at}: emoji missing`);
    const text = `${item.name} ${item.emoji}`;
    for (const word of ROMANCE_WORDS) if (text.includes(word)) errors.push(`${at}: forbidden word ${word}`);
  });
  return errors;
}

/* ---------- lines ---------- */
export const LINE_TRIGGERS = [
  'level-5-first-visit',
  'level-8-greeting',
  'level-10-spot',
  'level-15-stay',
  'level-20-frame',
  'correct-cheer',
  'wrong-retry',
  'attendance-streak',
  'expression-sleepy',
  'expression-curious',
] as const;
export type LineTrigger = (typeof LINE_TRIGGERS)[number];
export interface CompanionLine {
  readonly id: string;
  readonly trigger: LineTrigger;
  readonly en: string;
  readonly ko: string;
}
export interface CompanionLinesJson {
  readonly version: 1;
  readonly lines: readonly CompanionLine[];
}
export const LINE_ID_PATTERN = /^cmp-[a-z0-9-]{1,32}$/;
export const LINE_MAX_WORDS = 8;
export const LINE_FORBIDDEN = ['love', 'heart', 'cute', 'hug', 'kiss', 'jealous', 'honey', 'dear', 'darling', 'sweetheart', 'girlfriend', 'boyfriend'];

export function validateCompanionLines(json: CompanionLinesJson): string[] {
  const errors: string[] = [];
  if ((json.version as number) !== 1) errors.push('version must be 1');
  const seen = new Set<string>();
  json.lines.forEach((line, i) => {
    const at = `lines[${String(i)}] ${line.id}`;
    if (!LINE_ID_PATTERN.test(line.id)) errors.push(`${at}: id must match ${String(LINE_ID_PATTERN)}`);
    if (seen.has(line.id)) errors.push(`${at}: duplicate id`);
    seen.add(line.id);
    if (!(LINE_TRIGGERS as readonly string[]).includes(line.trigger)) errors.push(`${at}: unknown trigger ${line.trigger}`);
    const words = line.en.trim().split(/\s+/).filter((w) => w.length > 0);
    if (words.length === 0 || words.length > LINE_MAX_WORDS) errors.push(`${at}: en must be 1..${String(LINE_MAX_WORDS)} words (${String(words.length)})`);
    const tokens: string[] = line.en.toLowerCase().match(/[a-z']+/g) ?? [];
    for (const word of LINE_FORBIDDEN) if (tokens.includes(word)) errors.push(`${at}: forbidden word ${word}`);
    if (line.ko.trim().length === 0) errors.push(`${at}: ko missing`);
    for (const word of ROMANCE_WORDS) if (line.ko.includes(word)) errors.push(`${at}: forbidden ko word ${word}`);
  });
  return errors;
}

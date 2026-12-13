import { describe, expect, it } from 'vitest';
import { AGE_BANDS, isElementary } from '../../lib/ageBand';
import { DECOR_CATALOG } from '../decorSource';
import { ALL_COMPANION_ITEMS, ALL_COMPANION_LINES, loadCompanionItems, loadCompanionLines } from './companionSource';
import {
  LINE_TRIGGERS,
  validateCompanionItems,
  validateCompanionLines,
  type CompanionItemDef,
  type CompanionItemsJson,
  type CompanionLinesJson,
} from './companionSchema';

const decorIds = DECOR_CATALOG.map((d) => d.id);
const items = (list: readonly CompanionItemDef[]): CompanionItemsJson => ({ version: 1, items: list });
const lines = (list: CompanionLinesJson['lines']): CompanionLinesJson => ({ version: 1, lines: list });
const good = ALL_COMPANION_ITEMS[0] as CompanionItemDef;
const goodWear = ALL_COMPANION_ITEMS.find((d) => d.kind === 'wear') as CompanionItemDef;

describe('companion items.json', () => {
  it('passes every rule', () => { expect(validateCompanionItems(items(ALL_COMPANION_ITEMS), decorIds)).toEqual([]); });
  it('has the three gifts at levels 5 / 8 / 20 and three wear slots at level 15', () => {
    const byId = (id: string) => ALL_COMPANION_ITEMS.find((d) => d.id === id);
    expect(byId('pal-invite-card')?.unlockLevel).toBe(5);
    expect(byId('pal-cushion')?.unlockLevel).toBe(8);
    expect(byId('pal-frame')?.unlockLevel).toBe(20);
    const wear = ALL_COMPANION_ITEMS.filter((d) => d.kind === 'wear');
    expect(wear.map((d) => d.slot).sort()).toEqual(['hand', 'head', 'neck']);
    expect(wear.every((d) => d.unlockLevel === 15)).toBe(true);
  });
  const bad: [string, CompanionItemDef | CompanionItemDef[]][] = [
    ['bad id pattern', { ...good, id: 'hat' }],
    ['reserved marker', { ...good, id: 'pal-visit' }],
    ['not a companion level', { ...good, unlockLevel: 6 }],
    ['wear without slot', { ...goodWear, slot: undefined } as unknown as CompanionItemDef],
    ['slot on a non-wear', { ...good, slot: 'head' }],
    ['face slot', { ...goodWear, slot: 'face' } as unknown as CompanionItemDef],
    ['romance word', { ...good, name: '여자'+'친구 쿠션' }],
    ['duplicate id', [good, good]],
    ['clash with decor id', { ...good, id: `pal-${decorIds[0] ?? 'x'}`.slice(0, 32) }],
  ];
  it.each(bad)('fails: %s', (name, def) => {
    const list = Array.isArray(def) ? def : [def];
    const errors = validateCompanionItems(items(list), name === 'clash with decor id' ? [list[0]?.id ?? ''] : decorIds);
    expect(errors.length).toBeGreaterThan(0);
  });
  it('fails with more than 16 items', () => {
    const many = Array.from({ length: 17 }, (_, i) => ({ ...good, id: `pal-x${String(i)}` }));
    expect(validateCompanionItems(items(many), decorIds).length).toBeGreaterThan(0);
  });
});

describe('companion lines.json', () => {
  it('passes every rule and has 30 lines', () => {
    expect(validateCompanionLines({ version: 1, lines: ALL_COMPANION_LINES })).toEqual([]);
    expect(ALL_COMPANION_LINES).toHaveLength(30);
  });
  it('every trigger has at least 3 lines and every id starts with cmp-', () => {
    for (const t of LINE_TRIGGERS) expect(ALL_COMPANION_LINES.filter((l) => l.trigger === t).length).toBeGreaterThanOrEqual(3);
    expect(ALL_COMPANION_LINES.every((l) => l.id.startsWith('cmp-'))).toBe(true);
  });
  const ok = { id: 'cmp-t', trigger: 'correct-cheer', en: 'Nice work today.', ko: '잘했어요.' } as const;
  it('accepts a valid line', () => { expect(validateCompanionLines(lines([ok]))).toEqual([]); });
  const badLines: readonly (readonly [string, Record<string, string>])[] = [
    ['id without cmp-', { ...ok, id: 'x-1' }],
    ['9 words', { ...ok, en: 'one two three four five six seven eight nine' }],
    ['empty en', { ...ok, en: ' ' }],
    ['unknown trigger', { ...ok, trigger: 'other' }],
    ['empty ko', { ...ok, ko: '' }],
    ['ko romance word', { ...ok, ko: '연애 시작' }],
    ...['love', 'heart', 'cute', 'hug', 'kiss', 'jealous', 'honey', 'dear', 'darling', 'sweetheart', 'girlfriend', 'boyfriend'].map(
      (w): readonly [string, Record<string, string>] => [`forbidden ${w}`, { ...ok, en: `Be my ${w}.` }],
    ),
  ];
  it.each(badLines)('fails: %s', (_name, line) => {
    expect(validateCompanionLines(lines([line as unknown as CompanionLinesJson['lines'][number]])).length).toBeGreaterThan(0);
  });
  it('fails on a duplicate id', () => { expect(validateCompanionLines(lines([ok, ok])).length).toBeGreaterThan(0); });
});

describe('loaders hide everything from elementary', () => {
  it.each(AGE_BANDS)('%s', (band) => {
    const e = isElementary(band);
    expect(loadCompanionItems(band)).toHaveLength(e ? 0 : ALL_COMPANION_ITEMS.length);
    expect(loadCompanionLines(band)).toHaveLength(e ? 0 : ALL_COMPANION_LINES.length);
  });
});

describe('companion text has no romance cues (Korean and English)', () => {
  const text = [...ALL_COMPANION_ITEMS.map((d) => d.name), ...ALL_COMPANION_LINES.flatMap((l) => [l.ko, l.en])].join(' ').toLowerCase();
  it.each(['여자'+'친구', '남자친구', '연애', '하트', '사랑', '신혼', '안아', 'love', 'heart', 'cute', 'hug', 'kiss', 'jealous', 'girlfriend', 'boyfriend'])('has no "%s"', (word) => {
    expect(text).not.toContain(word);
  });
});

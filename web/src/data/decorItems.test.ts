/** Checks the real decorItems.json (ADR 0014 1절, docs/content/decor-items-v1.md). */
import { describe, expect, it } from 'vitest';
import { GRADE_BANDS } from '../lib/grade';
import { DECOR_ID_PATTERN, type DecorKind } from './decorSchema';
import { DECOR_CATALOG } from './decorSource';
import { STICKER_CATALOG } from './stickerSource';
import { SEASON_GIFT_DONE, seasonDaysLeftText } from '../lib/decorTone';
import { WINTER_PARENT_NOTE } from '../lib/seasonNote';

const FORBIDDEN = [
  '확률',
  '가격',
  '유료',
  '한정',
  '희귀',
  '특별',
  '레어',
  '등급',
  '뽑기',
  '마감',
  '놓치면',
  '곧사라져요',
  '서둘러',
  '마지막기회',
  '지금만',
  '이번겨울',
  '이번시즌',
  '올겨울',
  '시즌한정',
  '기간한정',
  '끝나기전',
  '끝나면',
  '종료',
  '얼른',
  '빨리',
  '사라져',
  '없어져',
  '다른친구들은',
  '벌써받았어요',
  '연속',
  '오늘안하면',
  '하루빠지면',
  '기다리고있어요',
  '매일해야',
];

function checkForbidden(raw: string, label: string) {
  // Only the home "겨울 선물까지 공부한 날 N일 더" phrasing is exempt from the "남은 N일" rule (spec 2-5).
  const stripped = raw.replace(/겨울\s*선물까지\s*공부한\s*날\s*\d+일\s*더/g, '').replace(/\s+/g, '');
  for (const word of FORBIDDEN) expect(stripped, `${label} has "${word}"`).not.toContain(word);
  expect(stripped, `${label} has D-N`).not.toMatch(/D-\d+/i);
  expect(stripped, `${label} has 남은 N일`).not.toMatch(/남은\d+일/);
}

const stickerIds = new Set(STICKER_CATALOG.map((s) => s.id));
const count = (kind: DecorKind) => DECOR_CATALOG.filter((d) => d.kind === kind).length;

describe('decorItems.json', () => {
  it('has 50 items plus the one default room (37 + 8 winter + 5 high star goals)', () => {
    expect(DECOR_CATALOG).toHaveLength(51);
    expect(DECOR_CATALOG.filter((d) => d.source.by === 'default')).toHaveLength(1);
    expect(DECOR_CATALOG.find((d) => d.source.by === 'default')?.kind).toBe('bg');
  });

  it('has the planned count per kind', () => {
    expect([count('head'), count('face'), count('neck'), count('hand')]).toEqual([8, 5, 6, 6]);
    expect([count('bg'), count('furniture'), count('wall'), count('floor')]).toEqual([7, 8, 5, 6]);
  });

  it('has unique ids that match the pattern, and order 1..n inside each kind', () => {
    const ids = DECOR_CATALOG.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(DECOR_ID_PATTERN);
    for (const kind of new Set(DECOR_CATALOG.map((d) => d.kind))) {
      expect(DECOR_CATALOG.filter((d) => d.kind === kind).map((d) => d.order)).toEqual(
        Array.from({ length: count(kind) }, (_, i) => i + 1),
      );
    }
  });

  it('has 25 star steps 1..25 in a row, strictly rising per grade band', () => {
    const steps = DECOR_CATALOG.flatMap((d) => (d.source.by === 'stars' ? [d.source] : [])).sort((a, b) => a.step - b.step);
    expect(steps.map((s) => s.step)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    for (const { id } of GRADE_BANDS) {
      const totals = steps.map((s) => s.stars[id]);
      expect(totals[0]).toBe(5);
      for (let i = 1; i < totals.length; i++) expect(totals[i]).toBeGreaterThan(totals[i - 1] ?? 0);
    }
    expect(steps[19]?.stars).toEqual({ '1-2': 370, '3-4': 430, '5-6': 500 });
    expect(steps[24]?.stars).toEqual({ '1-2': 1000, '3-4': 1100, '5-6': 1200 });
  });

  it('names real stickers in every set and keeps 1 <= need <= length', () => {
    const sets = DECOR_CATALOG.flatMap((d) => (d.source.by === 'set' ? [d.source] : []));
    expect(sets).toHaveLength(6);
    for (const set of sets) {
      expect(new Set(set.stickers).size).toBe(set.stickers.length);
      for (const id of set.stickers) expect(stickerIds.has(id)).toBe(true);
      expect(set.need).toBeGreaterThanOrEqual(1);
      expect(set.need).toBeLessThanOrEqual(set.stickers.length);
    }
  });

  it('has box orders 1..11', () => {
    const orders = DECOR_CATALOG.flatMap((d) => (d.source.by === 'box' ? [d.source.order] : [])).sort((a, b) => a - b);
    expect(orders).toEqual(Array.from({ length: 11 }, (_, i) => i + 1));
  });

  it('uses svg art for every wear item', () => {
    for (const d of DECOR_CATALOG.filter((x) => ['head', 'face', 'neck', 'hand'].includes(x.kind))) {
      expect(d.art.type).toBe('svg');
    }
  });

  it('has no forbidden words in names, english words, hints, home copy, or parent note (space-insensitive)', () => {
    for (const d of DECOR_CATALOG) {
      const text = [d.name, d.english ?? '', ...Object.values(d.hint)].join(' ');
      checkForbidden(text, d.id);
      for (const band of GRADE_BANDS) expect(d.hint[band.id].length).toBeGreaterThan(0);
    }
    for (const band of GRADE_BANDS) checkForbidden(SEASON_GIFT_DONE[band.id], `SEASON_GIFT_DONE[${band.id}]`);
    checkForbidden(seasonDaysLeftText(3), 'seasonDaysLeftText');
    // Parent note explicitly allows "연속이 아니어도 돼요" and "확률은 없어요".
    const parentFiltered = WINTER_PARENT_NOTE.replace(/연속이\s*아니어도\s*돼요|확률은\s*없어요/g, '');
    checkForbidden(parentFiltered, 'WINTER_PARENT_NOTE');
    expect(WINTER_PARENT_NOTE).toContain('겨울이 끝나도 같은 방법으로 계속 받을 수 있어요');
  });
});

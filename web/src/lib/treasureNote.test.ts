import { describe, expect, it } from 'vitest';
import type { DecorDef } from '../data/decorSchema';
import type { StickerDef } from '../data/stickerSchema';
import { GRADE_BANDS } from './grade';
import { emptyProgress, type Progress } from './learning';
import { BOX_BUTTONS, TREASURE_TAG, boxArrivalCopy, boxOpenedCopy, boxPraiseCopy } from './rewardCopy';
import { nextBoxContent, openBox } from './treasure';
import { BOX_PARENT_NOTE } from './treasureNote';

const FORBIDDEN = /%|확률|가격|유료|한정|랜덤|뽑기|티켓/;
const RATIO_TEXT = /40\/30\/30|40%|30%/;

const text = { '1-2': 'x', '3-4': 'x', '5-6': 'x' } as const;
const STICKERS_12: StickerDef[] = Array.from({ length: 12 }, (_, i) => ({
  id: `t${String(i + 1)}`,
  set: 'treasure',
  order: i + 1,
  emoji: '🎈',
  condition: { kind: 'treasure' },
  name: `t${String(i + 1)}`,
  hint: text,
  cheer: text,
}));
const BOX_11: DecorDef[] = Array.from({ length: 11 }, (_, i) => ({
  id: `b${String(i + 1)}`,
  kind: 'face',
  order: i + 1,
  art: { type: 'svg' },
  name: `b${String(i + 1)}`,
  hint: text,
  source: { by: 'box', order: i + 1 },
}));

describe('BOX_PARENT_NOTE (V1-9, V1-9b)', () => {
  it('V1-9: contains no forbidden wording outside the single negated "확률은 없고" phrase', () => {
    const withoutAllowedNegation = BOX_PARENT_NOTE.replace('확률은 없고', '');
    expect(withoutAllowedNegation).not.toMatch(FORBIDDEN);
    expect(BOX_PARENT_NOTE).not.toMatch(RATIO_TEXT);
  });

  it('V1-9: box copy contains no forbidden or 40/30/30 wording', () => {
    const boxStrings = [
      TREASURE_TAG,
      ...Object.values(BOX_BUTTONS),
      ...GRADE_BANDS.flatMap(({ id: b }) => [
        boxArrivalCopy(b, 1).title ?? '',
        boxArrivalCopy(b, 1).sub ?? '',
        boxArrivalCopy(b, 2).title ?? '',
        boxArrivalCopy(b, 2).sub ?? '',
        boxOpenedCopy(b, '별', 1, 12).title,
        boxOpenedCopy(b, '별', 1, 12).sub ?? '',
        boxPraiseCopy(b) ?? '',
      ]),
    ];
    for (const s of boxStrings) {
      expect(s).not.toMatch(FORBIDDEN);
      expect(s).not.toMatch(RATIO_TEXT);
    }
  });

  it('V1-9b: includes all three required legal notices', () => {
    expect(BOX_PARENT_NOTE).toContain('지금은 구매할 수 없어요');
    expect(BOX_PARENT_NOTE).toContain('한쪽을 다 받으면 남은 것만 나와요');
    expect(BOX_PARENT_NOTE).toContain('이 기기에만 저장되고, 앱 데이터를 지우면 함께 지워져요');
  });

  it('V1-9b: if the note says "번갈아", nextBoxContent actually alternates sticker and item from a fresh profile', () => {
    if (!BOX_PARENT_NOTE.includes('번갈아')) return;
    let p: Progress = emptyProgress();
    const now = new Date('2026-12-05T03:00:00Z');
    for (let i = 0; i < 22; i += 1) {
      const expectedKind = i % 2 === 0 ? 'sticker' : 'item';
      expect(nextBoxContent(p, STICKERS_12, BOX_11)?.kind).toBe(expectedKind);
      const opened = openBox({ ...p, treasure: { day: '2026-12-05', boxes: 0, pending: 1 } }, STICKERS_12, BOX_11, now);
      expect(opened.content?.kind).toBe(expectedKind);
      p = opened.progress;
    }
  });
});

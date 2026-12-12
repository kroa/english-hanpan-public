import { describe, expect, it } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { nextBoxContent, openBox } from '../lib/treasure';
import { BOX_PARENT_NOTE } from '../lib/treasureNote';
import { DECOR_CATALOG } from './decorSource';
import { STICKER_CATALOG } from './stickerSource';

const FORBIDDEN = /%|확률|가격|유료|한정|랜덤|뽑기|티켓/;
const RATIO_TEXT = /40\/30\/30|40%|30%/;

describe('box catalog & parent note consistency (V1-1, V1-9, V1-9b)', () => {
  it('V1-9: decor catalog items contain no forbidden or 40/30/30 wording', () => {
    for (const d of DECOR_CATALOG) {
      for (const s of [d.name, d.hint['1-2'], d.hint['3-4'], d.hint['5-6']]) {
        expect(s).not.toMatch(FORBIDDEN);
        expect(s).not.toMatch(RATIO_TEXT);
      }
    }
  });

  it('V1-1 & V1-9b: real catalogs alternate 23 boxes (sticker -> 별 안경 -> sticker -> 하트 볼터치 ...) and 24th is null', () => {
    expect(BOX_PARENT_NOTE).toContain('번갈아');
    let p: Progress = emptyProgress();
    const now = new Date('2026-12-05T03:00:00Z');
    const contents: { kind: string; id: string; name: string }[] = [];
    for (let i = 0; i < 23; i += 1) {
      const opened = openBox({ ...p, treasure: { day: '2026-12-05', boxes: 0, pending: 1 } }, STICKER_CATALOG, DECOR_CATALOG, now);
      expect(opened.content).not.toBeNull();
      if (opened.content) {
        contents.push({ kind: opened.content.kind, id: opened.content.def.id, name: opened.content.def.name });
      }
      p = opened.progress;
    }
    expect(contents[0]?.kind).toBe('sticker');
    expect(contents[1]).toEqual({ kind: 'item', id: 'face-star', name: '별 안경' });
    expect(contents[2]?.kind).toBe('sticker');
    expect(contents[3]).toEqual({ kind: 'item', id: 'face-blush', name: '하트 볼터치' });
    expect(contents[22]?.kind).toBe('sticker');
    expect(nextBoxContent(p, STICKER_CATALOG, DECOR_CATALOG)).toBeNull();
  });
});

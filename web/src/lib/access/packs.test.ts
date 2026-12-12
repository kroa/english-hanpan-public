import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { CatalogJson, PackJson } from '../../data/schema';
import { LISTEN_CONFIG } from '../game/listen';
import { GRADES } from '../grade';
import { FREE_PACK_IDS, freePackFor, isPackOpen, todayPackId } from './packs';

const ON = true;

describe('free packs', () => {
  it('one free pack per grade', () => {
    expect(FREE_PACK_IDS).toEqual({
      1: ['g1-animals'],
      2: ['g2-food'],
      3: ['g3-school'],
      4: ['g4-town'],
      5: ['g5-transport'],
      6: ['g6-nature'],
    });
    expect(freePackFor(3)).toBe('g3-school');
    expect(freePackFor(6)).toBe('g6-nature');
  });

  it('only the own grade free pack is open', () => {
    expect(isPackOpen('g1-animals', 1, ON)).toBe(true);
    expect(isPackOpen('g2-food', 1, ON)).toBe(false);
    expect(isPackOpen('g1-animals', 2, ON)).toBe(false);
    expect(isPackOpen('g4-town', 3, ON)).toBe(false);
    expect(isPackOpen('g5-jobs', 5, ON)).toBe(false);
    expect(isPackOpen('nope', 6, ON)).toBe(false);
  });

  it('today pack with limits on: always the own grade free pack, even with many grade packs', () => {
    const ids = ['g5-transport', 'g5-jobs'];
    expect(todayPackId(undefined, 5, ON, ids)).toBe('g5-transport');
    expect(todayPackId('g5-transport', 5, ON, ids)).toBe('g5-transport');
    expect(todayPackId('g5-jobs', 5, ON, ids)).toBe('g5-transport');
    expect(todayPackId('g1-animals', 6, ON)).toBe('g6-nature');
    expect(todayPackId('gone-pack', 3, ON)).toBe('g3-school');
    // an old (retired) pack id saved before ADR 0012 just starts at the free pack
    expect(todayPackId('b34-food', 4, ON)).toBe('g4-town');
  });
});

describe('free packs against the real word data (ADR 0012 3절)', () => {
  const dataDir = new URL('../../data/', import.meta.url);
  const readJson = (relative: string): unknown => JSON.parse(readFileSync(new URL(relative, dataDir), 'utf8'));
  const catalog = readJson('catalog.json') as CatalogJson;

  it.each(GRADES)('grade %s: the free pack exists, belongs to the grade and has >= questionCount + 4 picture words', (grade) => {
    for (const id of FREE_PACK_IDS[grade]) {
      const meta = catalog.packs.find((p) => p.id === id);
      expect(meta, `${id} in catalog`).toBeDefined();
      expect(meta?.grade).toBe(grade);
      const { words } = readJson(`packs/${id}.json`) as PackJson;
      const pictures = words.filter((w) => w.pictureOk && w.emoji !== undefined).length;
      expect(pictures).toBeGreaterThanOrEqual(LISTEN_CONFIG[grade].questionCount + 4);
    }
  });

  it('every catalog pack has a grade and at most one free pack per grade is exposed', () => {
    for (const grade of GRADES) expect(FREE_PACK_IDS[grade]).toHaveLength(1);
    for (const p of catalog.packs) expect(GRADES).toContain(p.grade);
  });
});

describe('limits off (test period)', () => {
  it('every pack is open for every grade, including previously locked ids', () => {
    for (const grade of GRADES) {
      for (const id of ['g1-animals', 'g3-school', 'g6-nature', 'nope']) {
        expect(isPackOpen(id, grade, false)).toBe(true);
      }
    }
  });

  const ids = ['g1-animals', 'g1-body', 'g1-colors'];

  it('today pack: nothing played yet starts at the free pack', () => {
    expect(todayPackId(undefined, 1, false, ids)).toBe('g1-animals');
    expect(todayPackId(undefined, 1, false)).toBe('g1-animals');
  });

  it('today pack: moves to the next open pack of the grade after every round, wrapping around', () => {
    expect(todayPackId('g1-animals', 1, false, ids)).toBe('g1-body');
    expect(todayPackId('g1-body', 1, false, ids)).toBe('g1-colors');
    expect(todayPackId('g1-colors', 1, false, ids)).toBe('g1-animals');
  });

  it('today pack: a single pack repeats itself', () => {
    expect(todayPackId('g4-town', 4, false, ['g4-town'])).toBe('g4-town');
  });

  it('today pack: a last pack that is gone, retired or from another grade falls back to the free pack', () => {
    expect(todayPackId('gone', 1, false, ids)).toBe('g1-animals');
    expect(todayPackId('b12-animals', 1, false, ids)).toBe('g1-animals');
    expect(todayPackId('g2-food', 1, false, ids)).toBe('g1-animals');
  });

  it('today pack: locked packs are skipped (limits on for a grade with one open pack)', () => {
    expect(todayPackId('g1-body', 1, true, ids)).toBe('g1-animals');
  });
});

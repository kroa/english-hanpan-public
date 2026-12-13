import { describe, expect, it } from 'vitest';
import { AGE_BANDS, isElementary, type AgeBand } from '../ageBand';
import { starsAtLevel } from '../level';
import type { Progress } from '../learning';
import { COMPANION_COPY } from './copy';
import { FIRST_VISIT_ITEM, VISIT_MARKER, companionPlan, markFirstVisit } from './unlock';

const ELEM = AGE_BANDS.filter(isElementary);
const OTHER: AgeBand[] = ['middle', 'high', 'adult'];
const NOW = new Date('2026-11-22T03:00:00Z');
const progress = (stars: number, items?: Record<string, string>): Progress =>
  ({ v: 1, stars, attendance: { lastDay: '2026-11-21', streak: 1, best: 1 }, words: {}, days: {}, ...(items ? { items } : {}) }) as unknown as Progress;

describe('companionPlan: elementary is blocked at every level', () => {
  it.each(ELEM)('%s gets the hidden plan even with 100000 stars', (band) => {
    const plan = companionPlan(band, 100000, {});
    expect(plan.visible).toBe(false);
    expect(plan.spot).toBe('none');
    expect(plan.needsFirstVisit).toBe(false);
    expect(plan.firstVisit || plan.greets || plan.bed || plan.movedIn || plan.familyPhoto).toBe(false);
  });
});

describe('companionPlan: unlock levels 5 / 8 / 10 / 15 / 20 (boundaries)', () => {
  const at = (level: number, delta = 0) => companionPlan('middle', starsAtLevel(level) + delta);
  it.each(OTHER)('%s is visible', (band) => { expect(companionPlan(band, 0).visible).toBe(true); });
  it('level 4 (99 stars) has nothing; level 5 (100 stars) starts the first visit', () => {
    expect(at(5, -1).level).toBe(4);
    expect(at(5, -1).firstVisit).toBe(false);
    expect(at(5, -1).needsFirstVisit).toBe(false);
    expect(at(5).level).toBe(5);
    expect(at(5).firstVisit).toBe(true);
    expect(at(5).needsFirstVisit).toBe(true);
  });
  it('level 8 greets, 7 does not', () => {
    expect(at(8, -1).greets).toBe(false);
    expect(at(8).greets).toBe(true);
  });
  it('level 10 has the bed spot, 9 does not', () => {
    expect(at(10, -1).spot).toBe('none');
    expect(at(10).bed).toBe(true);
    expect(at(10).spot).toBe('bed');
  });
  it('level 15 moves in beside Mongle, 14 stays on the bed', () => {
    expect(at(15, -1).spot).toBe('bed');
    expect(at(15).movedIn).toBe(true);
    expect(at(15).spot).toBe('beside');
  });
  it('level 20 adds the family photo, 19 does not', () => {
    expect(at(20, -1).familyPhoto).toBe(false);
    expect(at(20).familyPhoto).toBe(true);
  });
  it('never goes back when stars grow', () => {
    let seen = false;
    for (let stars = 0; stars <= 2000; stars += 1) {
      const p = companionPlan('adult', stars);
      if (seen) expect(p.firstVisit).toBe(true);
      seen = seen || p.firstVisit;
    }
  });
  it('the stored gift ends the first visit', () => {
    expect(companionPlan('high', 100, { [FIRST_VISIT_ITEM]: '2026-11-22' }).needsFirstVisit).toBe(false);
  });
});

describe('markFirstVisit', () => {
  it('writes the gift with the KST day once and is stable on repeat', () => {
    const next = markFirstVisit(progress(100), 'middle', NOW);
    expect(next.items).toEqual({ [FIRST_VISIT_ITEM]: '2026-11-22', [VISIT_MARKER]: '2026-11-22' });
    expect(markFirstVisit(next, 'middle', NOW)).toBe(next);
  });
  it('keeps other items', () => {
    expect(markFirstVisit(progress(100, { 'rug-a': '2026-11-01' }), 'adult', NOW).items).toEqual({
      'rug-a': '2026-11-01',
      [FIRST_VISIT_ITEM]: '2026-11-22',
      [VISIT_MARKER]: '2026-11-22',
    });
  });
  it('does nothing at level 4', () => {
    const p = progress(99);
    expect(markFirstVisit(p, 'middle', NOW)).toBe(p);
  });
  it.each(ELEM)('refuses to write the gift for %s (depth defense)', (band) => {
    const p = progress(5000);
    expect(markFirstVisit(p, band, NOW)).toBe(p);
  });
});

describe('companion copy', () => {
  const text = Object.values(COMPANION_COPY).join(' ');
  it.each(['여자'+'친구', '연애', '하트', '사랑', '신혼', '남자친구', '친구가 생', '안아', 'love', 'heart', 'cute', 'hug', 'kiss', 'jealous', 'girlfriend', 'boyfriend'])('has no "%s"', (word) => {
    expect(text.toLowerCase()).not.toContain(word);
  });
  it('uses the agreed name', () => { expect(COMPANION_COPY.name).toBe('단짝 강아지'); });
});

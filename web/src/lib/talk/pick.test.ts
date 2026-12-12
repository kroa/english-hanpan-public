import { describe, expect, it } from 'vitest';
import type { TalkSceneMeta } from '../../data/talkSchema';
import { GRADES, type Grade } from '../grade';
import { pickHomeTalk, pickTalkScene, scenesForGrade } from './pick';

const meta = (id: string, grade: Grade, order = 1): TalkSceneMeta => ({
  id,
  grade,
  order,
  topic: 't',
  titleKo: id,
  titleEn: id,
  icon: '👋',
  addedAt: '2026-11-24',
});
// Deliberately out of order to prove the sort.
const ALL = [meta('g6', 6), meta('g3b', 3, 2), meta('g4', 4), meta('g1', 1), meta('g3a', 3, 1), meta('g5', 5), meta('g2', 2)];
const ids = (list: readonly (TalkSceneMeta | null)[]) => list.map((s) => s?.id);

describe('scenesForGrade', () => {
  it('same mood group, at or below the grade, own grade first, then lower grades from the top down', () => {
    expect(ids(scenesForGrade(ALL, 1))).toEqual(['g1']);
    expect(ids(scenesForGrade(ALL, 2))).toEqual(['g2', 'g1']);
    expect(ids(scenesForGrade(ALL, 3))).toEqual(['g3a', 'g3b']);
    expect(ids(scenesForGrade(ALL, 4))).toEqual(['g4', 'g3a', 'g3b']);
    expect(ids(scenesForGrade(ALL, 5))).toEqual(['g5']);
    expect(ids(scenesForGrade(ALL, 6))).toEqual(['g6', 'g5']);
  });
  it('never shows a scene of a higher grade or of another mood group', () => {
    for (const grade of GRADES) {
      for (const s of scenesForGrade(ALL, grade)) expect(s.grade).toBeLessThanOrEqual(grade);
    }
    // grade 5 does not reach down into the 3-4 group, grade 3 does not see grade 2.
    expect(ids(scenesForGrade(ALL, 5))).not.toContain('g4');
    expect(ids(scenesForGrade(ALL, 3))).not.toContain('g2');
  });
  it('a grade without a scene of its own falls back to the years below it (every grade keeps at least one)', () => {
    const noG2 = ALL.filter((s) => s.id !== 'g2');
    expect(ids(scenesForGrade(noG2, 2))).toEqual(['g1']);
    const noG4 = ALL.filter((s) => s.id !== 'g4');
    expect(ids(scenesForGrade(noG4, 4))).toEqual(['g3a', 'g3b']);
    const noG6 = ALL.filter((s) => s.id !== 'g6');
    expect(ids(scenesForGrade(noG6, 6))).toEqual(['g5']);
  });
  it('handles boundaries: empty list, grade without scenes below it, no mutation', () => {
    expect(scenesForGrade([], 3)).toEqual([]);
    expect(scenesForGrade([meta('g2', 2)], 1)).toEqual([]);
    expect(scenesForGrade([meta('g1', 1)], 5)).toEqual([]);
    const copy = [...ALL];
    scenesForGrade(ALL, 4);
    expect(ALL).toEqual(copy);
  });
});

describe('pickTalkScene', () => {
  it('own grade scene first when nothing is done (no record at all, or empty record)', () => {
    expect(pickTalkScene(ALL, 3, undefined)?.id).toBe('g3a');
    expect(pickTalkScene(ALL, 3, {})?.id).toBe('g3a');
    expect(pickTalkScene(ALL, 4, undefined)?.id).toBe('g4');
    expect(pickTalkScene(ALL, 2, undefined)?.id).toBe('g2');
  });
  it('first not-yet-done scene in list order; lower grade scenes come after the own grade', () => {
    expect(pickTalkScene(ALL, 4, { g4: { best: 3, last: '2026-11-20' } })?.id).toBe('g3a');
    expect(pickTalkScene(ALL, 4, { g4: { best: 3, last: '2026-11-20' }, g3a: { best: 3, last: '2026-11-20' } })?.id).toBe('g3b');
    expect(pickTalkScene(ALL, 3, { g3a: { best: 3, last: '2026-11-20' } })?.id).toBe('g3b');
    expect(pickTalkScene(ALL, 3, { g3b: { best: 1, last: '2026-11-20' } })?.id).toBe('g3a');
  });
  it('ignores records of other grades and unknown ids', () => {
    expect(pickTalkScene(ALL, 3, { g1: { best: 3, last: '2026-11-20' }, nope: { best: 3, last: '2026-11-20' } })?.id).toBe('g3a');
  });
  it('all done: the one finished longest ago; tie → list order', () => {
    const done = {
      g4: { best: 3, last: '2026-11-22' },
      g3a: { best: 3, last: '2026-11-20' },
      g3b: { best: 3, last: '2026-11-21' },
    };
    expect(pickTalkScene(ALL, 4, done)?.id).toBe('g3a');
    expect(pickTalkScene(ALL, 4, { ...done, g3a: { best: 3, last: '2026-11-22' } })?.id).toBe('g3b');
    expect(
      pickTalkScene(ALL, 4, { g4: { best: 3, last: '2026-11-20' }, g3a: { best: 1, last: '2026-11-20' }, g3b: { best: 3, last: '2026-11-20' } })?.id,
    ).toBe('g4');
  });
  it('a grade with a single scene always returns it; no scene → null', () => {
    expect(pickTalkScene([meta('g1', 1)], 1, { g1: { best: 3, last: '2026-11-20' } })?.id).toBe('g1');
    expect(pickTalkScene([], 3, undefined)).toBeNull();
    expect(pickTalkScene(ALL, 1, undefined)?.id).toBe('g1');
  });
  it('every grade 1~6 gets a scene when each grade has one of its own', () => {
    for (const grade of GRADES) expect(pickTalkScene(ALL, grade, undefined)?.grade, `grade ${String(grade)}`).toBe(grade);
  });
});

describe('pickHomeTalk', () => {
  const all = () => true;
  it('limits off (all open): same as pickTalkScene', () => {
    expect(pickHomeTalk(ALL, 5, undefined, all)?.id).toBe('g5');
    expect(pickHomeTalk(ALL, 6, undefined, all)?.id).toBe('g6');
  });
  it('only the free taster is open: every grade gets it (also 1~2 and 5~6)', () => {
    const only = (id: string) => id === 'g3a';
    for (const grade of GRADES) expect(pickHomeTalk(ALL, grade, undefined, only)?.id, `grade ${String(grade)}`).toBe('g3a');
    expect(pickHomeTalk(ALL, 3, { g3a: { best: 3, last: '2026-11-20' } }, only)?.id).toBe('g3a');
  });
  it('nothing open or no scenes: null', () => {
    expect(pickHomeTalk(ALL, 3, undefined, () => false)).toBeNull();
    expect(pickHomeTalk([], 3, undefined, all)).toBeNull();
  });
});

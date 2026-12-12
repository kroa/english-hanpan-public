import { describe, expect, it } from 'vitest';
import type { CourseDef, UnitDef } from '../../data/courseSchema';
import { emptyProgress } from '../learning';
import { roundOutcome } from '../game/round';
import { buildCourseMap } from './courseMap';
import { coursesForBand } from './courseList';
import { settleUnit } from './settleUnit';
import { bundledSource, createUnitSource, type UnitSource } from './unitSource';
import { isUnitOpen, nextUnit, recordUnitResult, unitStatus, type CourseDone } from './unlock';

const entry = (id: string, free = true) => ({ id, title: id, topic: 't', free });
const course = (n: number, free = true): CourseDef => ({ id: 'c1', band: 'middle', title: '코스', units: Array.from({ length: n }, (_, i) => entry(`u${String(i + 1)}`, free)) });
const c3 = course(3);
const done = (m: Record<string, 1 | 2 | 3>): CourseDone => ({ c1: m });

describe('unitStatus / isUnitOpen', () => {
  it('first unit is open with no progress', () => {
    expect(unitStatus(c3, {}, 'u1')).toBe('open');
    expect(isUnitOpen(c3, {}, 'u1')).toBe(true);
  });
  it('unit 2 follows the previous unit stars: none locked, 1 and 3 open', () => {
    expect(unitStatus(c3, {}, 'u2')).toBe('locked');
    expect(isUnitOpen(c3, {}, 'u2')).toBe(false);
    expect(unitStatus(c3, done({ u1: 1 }), 'u2')).toBe('open');
    expect(unitStatus(c3, done({ u1: 3 }), 'u2')).toBe('open');
  });
  it('a done unit stays done even when the previous record is gone; only one unit back is checked', () => {
    expect(unitStatus(c3, done({ u2: 2 }), 'u2')).toBe('done');
    expect(unitStatus(c3, done({ u3: 1 }), 'u3')).toBe('done');
    expect(unitStatus(c3, done({ u1: 1 }), 'u3')).toBe('locked');
    expect(unitStatus(c3, done({ u2: 1 }), 'u3')).toBe('open');
    expect(unitStatus(c3, done({ u2: 1 }), 'u1')).toBe('open');
  });
  it('unknown unit id is null / false; prototype keys are not progress', () => {
    expect(unitStatus(c3, {}, 'nope')).toBeNull();
    expect(isUnitOpen(c3, {}, 'nope')).toBe(false);
    expect(unitStatus(c3, {}, 'constructor')).toBeNull();
    expect(unitStatus({ ...c3, id: 'constructor' }, {}, 'u2')).toBe('locked');
  });
  it('one-unit and empty courses', () => {
    expect(unitStatus(course(1), {}, 'u1')).toBe('open');
    expect(nextUnit(course(0), {})).toBeNull();
  });
});

describe('nextUnit', () => {
  it('first unit with no progress, then k+1, then null when all done', () => {
    expect(nextUnit(c3, {})?.id).toBe('u1');
    expect(nextUnit(c3, done({ u1: 2 }))?.id).toBe('u2');
    expect(nextUnit(c3, done({ u1: 2, u2: 1 }))?.id).toBe('u3');
    expect(nextUnit(c3, done({ u1: 2, u2: 1, u3: 3 }))).toBeNull();
  });
  it('skipped data: only the middle unit done -> first open unit is unit 1', () => {
    expect(nextUnit(c3, done({ u2: 1 }))?.id).toBe('u1');
    expect(nextUnit(c3, done({ u1: 1, u3: 1 }))?.id).toBe('u2');
  });
});

describe('recordUnitResult', () => {
  it.each([0, -1, 4, 1.5, Number.NaN, '2' as unknown as number, Infinity])('invalid stars %s change nothing', (stars) => {
    const input = done({ u1: 2 });
    expect(recordUnitResult(input, 'c1', 'u1', stars)).toBe(input);
  });
  it('raises the best stars but never lowers them', () => {
    expect(recordUnitResult({}, 'c1', 'u1', 1)).toEqual({ c1: { u1: 1 } });
    expect(recordUnitResult(done({ u1: 1 }), 'c1', 'u1', 3)).toEqual({ c1: { u1: 3 } });
    const kept = done({ u1: 3 });
    expect(recordUnitResult(kept, 'c1', 'u1', 1)).toBe(kept);
  });
  it('does not mutate a frozen input and keeps other units and courses', () => {
    const input = Object.freeze({ c1: Object.freeze({ u1: 1 as const }), c2: Object.freeze({ x: 2 as const }) });
    const out = recordUnitResult(input, 'c1', 'u2', 2);
    expect(out).toEqual({ c1: { u1: 1, u2: 2 }, c2: { x: 2 } });
    expect(input.c1).toEqual({ u1: 1 });
  });
  it('rejects ids that break the id pattern', () => {
    expect(recordUnitResult({}, '__proto__', 'u1', 2)).toEqual({});
    expect(recordUnitResult({}, 'c1', 'U 1', 2)).toEqual({});
    expect(Object.keys(recordUnitResult({}, 'c1', '__proto__', 2))).toEqual([]);
  });
});

describe('buildCourseMap', () => {
  it('keeps index order, counts done, marks exactly one next', () => {
    const view = buildCourseMap(c3, done({ u1: 3 }));
    expect(view.nodes.map((n) => [n.id, n.status, n.stars, n.isNext])).toEqual([
      ['u1', 'done', 3, false],
      ['u2', 'open', 0, true],
      ['u3', 'locked', 0, false],
    ]);
    expect([view.doneCount, view.totalCount]).toEqual([1, 3]);
  });
  it('no next node when everything is done', () => {
    expect(buildCourseMap(c3, done({ u1: 1, u2: 1, u3: 1 })).nodes.some((n) => n.isNext)).toBe(false);
  });
  it('paid nodes map to access paid and their status follows progress only', () => {
    const paid = course(2, false);
    const view = buildCourseMap(paid, {});
    expect(view.nodes.map((n) => [n.access, n.status])).toEqual([['paid', 'open'], ['paid', 'locked']]);
  });
});

describe('coursesForBand', () => {
  const all: CourseDef[] = [
    { ...c3, id: 'mid-basic', band: 'middle' },
    { ...c3, id: 'high-vocab', band: 'high' },
    { ...c3, id: 'adult-daily', band: 'adult' },
  ];
  it('elementary bands have no course', () => {
    for (const b of ['elem-1', 'elem-2', 'elem-3', 'elem-4', 'elem-5', 'elem-6'] as const) expect(coursesForBand(b, all)).toEqual([]);
  });
  it('middle, high and adult map to their course', () => {
    expect(coursesForBand('middle', all).map((c) => c.id)).toEqual(['mid-basic']);
    expect(coursesForBand('high', all).map((c) => c.id)).toEqual(['high-vocab']);
    expect(coursesForBand('adult', all).map((c) => c.id)).toEqual(['adult-daily']);
  });
});

describe('createUnitSource', () => {
  const unit = (free: boolean): UnitDef => ({ id: 'u1', courseId: 'c1', title: 't', topic: 't', free, words: [], sentences: [] });
  const spy = (name: string, calls: string[], result?: UnitDef | null): UnitSource => ({
    load: (c, u) => {
      calls.push(`${name}:${c}/${u}`);
      return Promise.resolve(result ? { ok: true, unit: result } : { ok: false, error: 'not_found' });
    },
  });
  const mixed: CourseDef = { ...course(0), units: [entry('u1', true), entry('u2', false)] };
  it('free goes to bundled only, paid to remote only', async () => {
    const calls: string[] = [];
    const src = createUnitSource({ bundled: spy('b', calls, unit(true)), remote: spy('r', calls, unit(false)) }, (id) => (id === 'c1' ? mixed : undefined));
    expect((await src.load('c1', 'u1')).ok).toBe(true);
    await src.load('c1', 'u2');
    expect(calls).toEqual(['b:c1/u1', 'r:c1/u2']);
  });
  it('remote null -> unavailable; unknown ids -> not_found', async () => {
    const src = createUnitSource({ bundled: spy('b', []), remote: null }, (id) => (id === 'c1' ? mixed : undefined));
    expect(await src.load('c1', 'u2')).toEqual({ ok: false, error: 'unavailable' });
    expect(await src.load('c1', 'zz')).toEqual({ ok: false, error: 'not_found' });
    expect(await src.load('zz', 'u1')).toEqual({ ok: false, error: 'not_found' });
  });
  it('bundledSource refuses a unit whose file says free:false', async () => {
    expect(await bundledSource(() => Promise.resolve(unit(false))).load('c1', 'u1')).toEqual({ ok: false, error: 'not_found' });
    expect((await bundledSource(() => Promise.resolve(unit(true))).load('c1', 'u1')).ok).toBe(true);
    expect(await bundledSource(() => Promise.resolve(null)).load('c1', 'u1')).toEqual({ ok: false, error: 'not_found' });
  });
});

describe('settleUnit', () => {
  const r = (wordId: string, firstTry: boolean) => ({ wordId, firstTry, correct: true, wrongTaps: firstTry ? 0 : 1 });
  const outcome = roundOutcome([r('a', true), r('b', true), r('c', true), r('d', false)]);
  const now = new Date('2026-12-12T03:00:00Z');
  it('adds stars once, counts the day and attendance, records the unit, keeps lastPackId', () => {
    const before = { ...emptyProgress(), lastPackId: 'g6-school' };
    const after = settleUnit(before, 'c1', 'u1', outcome, now);
    expect(after.stars).toBe(outcome.stars);
    expect(after.courseDone).toEqual({ c1: { u1: outcome.stars } });
    expect(after.lastPackId).toBe('g6-school');
    expect(after.attendance.streak).toBe(1);
    expect(after.days['2026-12-12']).toMatchObject({ plays: 1, stars: outcome.stars, correct: 3, total: 4 });
    expect(after.words.d).toMatchObject({ c: 0, w: 1 });
    expect(before.courseDone).toBeUndefined();
  });
  it('a lower replay adds stars but does not lower the best', () => {
    const first = settleUnit(emptyProgress(), 'c1', 'u1', roundOutcome([r('a', true)]), now);
    const second = settleUnit(first, 'c1', 'u1', roundOutcome([r('a', false)]), now);
    expect(second.courseDone).toEqual({ c1: { u1: 3 } });
    expect(second.stars).toBe(first.stars + 1);
  });
});

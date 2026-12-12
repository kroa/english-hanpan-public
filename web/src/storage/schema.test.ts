import { describe, expect, it } from 'vitest';
import { emptyProgress } from '../lib/learning';
import { parseProgress, serializeProgress } from './schema';
import {
  buildMigrationBackup,
  CREATED_AT_MAX_CHARS,
  MIGRATION_BACKUP_MAX_CHARS,
  backupKey,
  migrate1to2,
  migrate2to3,
  migrationBackupKey,
  parseProfile,
  PROFILE_KEY,
  serializeProfile,
} from './schema';

const profile = { id: 'a1', nickname: '콩이', grade: 2, createdAt: '2026-11-22T00:00:00.000Z' } as const;
/** The in-memory profile (grade is derived from ageBand). */
const mem = { ...profile, ageBand: 'elem-2' } as const;
const json = (v: unknown) => JSON.stringify(v);

describe('parseProfile', () => {
  it('reads what serializeProfile wrote', () => {
    expect(parseProfile(serializeProfile(mem))).toEqual({ ok: true, value: { v: 3, profile: mem, migrated: false, backup: null } });
  });

  it('is missing when the key is absent', () => {
    expect(parseProfile(null)).toEqual({ ok: false, reason: 'missing' });
  });

  it('reports a newer version without touching it', () => {
    expect(parseProfile(json({ v: 4, profile }))).toEqual({ ok: false, reason: 'newer_version' });
    expect(parseProfile(json({ v: 99, somethingElse: true }))).toEqual({ ok: false, reason: 'newer_version' });
  });

  it.each([
    ['not JSON', '{oops'],
    ['empty string', ''],
    ['null', 'null'],
    ['array', '[]'],
    ['number', '1'],
    ['no version', json({ profile })],
    ['version 0', json({ v: 0, profile })],
    ['version as string', json({ v: '2', profile })],
    ['fractional version', json({ v: 1.5, profile })],
    ['no profile', json({ v: 2 })],
    ['profile list (old ADR shape)', json({ v: 2, profiles: [profile] })],
    ['empty id', json({ v: 2, profile: { ...profile, id: '' } })],
    ['empty nickname', json({ v: 2, profile: { ...profile, nickname: '' } })],
    ['9-char nickname', json({ v: 2, profile: { ...profile, nickname: '가나다라마바사아자' } })],
    ['untrimmed nickname', json({ v: 2, profile: { ...profile, nickname: ' 콩 ' } })],
    ['unknown grade', json({ v: 2, profile: { ...profile, grade: 7 } })],
    ['grade 0', json({ v: 2, profile: { ...profile, grade: 0 } })],
    ['grade as string', json({ v: 2, profile: { ...profile, grade: '3' } })],
    ['grade as old band', json({ v: 2, profile: { ...profile, grade: '3-4' } })],
    ['fractional grade', json({ v: 2, profile: { ...profile, grade: 2.5 } })],
    ['confirmGrade false', json({ v: 2, profile: { ...profile, confirmGrade: false } })],
    ['confirmGrade string', json({ v: 2, profile: { ...profile, confirmGrade: 'true' } })],
    ['v1 with empty id', json({ v: 1, profile: { id: '', nickname: '콩이', grade: '3-4', createdAt: profile.createdAt } })],
    ['v1 with bad date', json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: '3-4', createdAt: 'x' } })],
    ['v1 without profile', json({ v: 1 })],
    ['bad date', json({ v: 2, profile: { ...profile, createdAt: 'yesterday' } })],
  ])('is corrupt for %s', (_label, raw) => {
    expect(parseProfile(raw)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('createdAt: 40 characters is the longest accepted, 41 is corrupt (T108)', () => {
    const at = (zeros: number) => `2026-11-22T00:00:00.${'0'.repeat(zeros)}Z`;
    expect(at(19)).toHaveLength(CREATED_AT_MAX_CHARS);
    expect(parseProfile(json({ v: 2, profile: { ...profile, createdAt: at(19) } })).ok).toBe(true);
    expect(parseProfile(json({ v: 2, profile: { ...profile, createdAt: at(20) } })).ok).toBe(false);
    expect(parseProfile(json({ v: 2, profile: { ...profile, createdAt: `2026-11-22${' '.repeat(5000)}` } }))).toEqual({
      ok: false,
      reason: 'corrupt',
    });
    expect(parseProfile(json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: '3-4', createdAt: at(20) } }))).toEqual({
      ok: false,
      reason: 'corrupt',
    });
  });

  it('accepts the boundary nicknames (1 and 8 characters)', () => {
    expect(parseProfile(json({ v: 2, profile: { ...profile, nickname: '콩' } })).ok).toBe(true);
    expect(parseProfile(json({ v: 2, profile: { ...profile, nickname: '가나다라마바사아' } })).ok).toBe(true);
  });

  it('drops unknown extra fields so nothing else is kept', () => {
    const result = parseProfile(json({ v: 2, profile: { ...profile, realName: 'x' } }));
    expect(result).toEqual({
      ok: true,
      value: { v: 3, profile: mem, migrated: true, backup: json({ v: 2, profile: { id: 'a1', nickname: '콩이', grade: 2, createdAt: profile.createdAt } }) },
    });
  });
});

describe('v1 -> v2 migration', () => {
  const v1 = (grade: unknown) => json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade, createdAt: profile.createdAt } });
  const gradeOf = (raw: string) => {
    const r = parseProfile(raw);
    return r.ok ? r.value.profile.grade : null;
  };

  it.each([
    ['1-2', 2],
    ['3-4', 4],
    ['5-6', 6],
  ])('maps band %s to grade %i and asks once', (band, grade) => {
    expect(parseProfile(v1(band))).toEqual({
      ok: true,
      value: {
        v: 3,
        migrated: true,
        profile: { ...profile, grade, ageBand: `elem-${grade}`, confirmGrade: true },
        backup: json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: band, createdAt: profile.createdAt } }),
      },
    });
  });

  it.each([['7-8'], [3], [null], [undefined], ['']])('turns the unknown band %j into grade 3, not corrupt', (band) => {
    expect(gradeOf(v1(band))).toBe(3);
    expect(parseProfile(v1(band))).toMatchObject({ ok: true, value: { migrated: true, profile: { confirmGrade: true } } });
  });

  it('leaves an already-v3 profile alone (no migrate, keeps its flag)', () => {
    const withFlag = { ...mem, grade: 4, ageBand: 'elem-4', confirmGrade: true } as const;
    expect(parseProfile(serializeProfile(withFlag))).toEqual({ ok: true, value: { v: 3, profile: withFlag, migrated: false, backup: null } });
  });

  it('the backup keeps the four validated fields only: extra fields of the old record are never copied', () => {
    const raw = json({
      v: 1,
      note: 'x'.repeat(5000),
      profile: { id: 'a1', nickname: '콩이', grade: '3-4', createdAt: profile.createdAt, realName: '김철수', blob: 'y'.repeat(5000) },
    });
    const result = parseProfile(raw);
    expect(result.ok && result.value.backup).toBe(
      json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: '3-4', createdAt: profile.createdAt } }),
    );
    expect(result.ok && (result.value.backup ?? '').length).toBeLessThanOrEqual(MIGRATION_BACKUP_MAX_CHARS);
    expect(result.ok && result.value.backup).not.toContain('realName');
  });

  it('an unknown old band is kept as null in the backup (nothing unvalidated is copied)', () => {
    const result = parseProfile(v1('<script>'));
    expect(result.ok && result.value.backup).toBe(
      json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: null, createdAt: profile.createdAt } }),
    );
  });

  it('the largest valid old profile (64-character id, 40-character createdAt) fits the size cap', () => {
    const big = { id: 'i'.repeat(64), nickname: '가나다라마바사아', grade: '5-6', createdAt: `2026-11-22T00:00:00.${'0'.repeat(19)}Z` };
    expect(big.createdAt).toHaveLength(CREATED_AT_MAX_CHARS);
    const result = parseProfile(json({ v: 1, profile: big }));
    expect(result.ok && result.value.backup).not.toBeNull();
    expect(result.ok && (result.value.backup ?? '').length).toBeLessThanOrEqual(MIGRATION_BACKUP_MAX_CHARS);
  });

  it('buildMigrationBackup returns null instead of exceeding the cap', () => {
    const huge = { id: 'i'.repeat(MIGRATION_BACKUP_MAX_CHARS), nickname: '콩이', grade: 4, ageBand: 'elem-4', createdAt: profile.createdAt } as const;
    expect(buildMigrationBackup({ grade: '3-4' }, huge)).toBeNull();
    expect(buildMigrationBackup(null, mem)).toBe(
      json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: null, createdAt: profile.createdAt } }),
    );
  });

  it('keeps the migration backup key apart from the corrupt-copy key', () => {
    expect(migrationBackupKey(PROFILE_KEY)).toBe('hanpan:backup:migrated:hanpan:v1:profile');
    expect(migrationBackupKey(PROFILE_KEY)).not.toBe(backupKey(PROFILE_KEY));
  });

  it('migrate1to2 does not touch non-objects', () => {
    expect(migrate1to2(null)).toBeNull();
    expect(migrate1to2('x')).toBe('x');
  });
});

describe('v2 -> v3 migration (ageBand)', () => {
  const v2 = (grade: unknown, extra: object = {}) => json({ v: 2, profile: { id: 'a1', nickname: '콩이', grade, createdAt: profile.createdAt, ...extra } });

  it.each([1, 2, 3, 4, 5, 6])('grade %i becomes elem-%i, everyone stays elementary', (grade) => {
    const r = parseProfile(v2(grade));
    expect(r.ok && r.value.profile).toEqual({ id: 'a1', nickname: '콩이', grade, ageBand: `elem-${String(grade)}`, createdAt: profile.createdAt });
    expect(r.ok && r.value.migrated).toBe(true);
  });

  it('keeps the confirmGrade flag and backs up the validated v2 fields only', () => {
    const r = parseProfile(v2(4, { confirmGrade: true, realName: '김철수', blob: 'x'.repeat(5000) }));
    expect(r.ok && r.value.profile.confirmGrade).toBe(true);
    expect(r.ok && r.value.backup).toBe(json({ v: 2, profile: { id: 'a1', nickname: '콩이', grade: 4, createdAt: profile.createdAt } }));
  });

  it('a v1 profile goes straight to v3 and keeps the v1 backup', () => {
    const r = parseProfile(json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: '5-6', createdAt: profile.createdAt } }));
    expect(r.ok && r.value.profile).toMatchObject({ grade: 6, ageBand: 'elem-6', confirmGrade: true });
    expect(r.ok && r.value.backup).toContain('"v":1');
  });

  it('migrate2to3 drops grade, adds ageBand, leaves non-objects alone, rejects a bad grade', () => {
    expect(migrate2to3({ id: 'a', grade: 4 })).toEqual({ id: 'a', ageBand: 'elem-4' });
    expect(migrate2to3(null)).toBeNull();
    expect(migrate2to3({ id: 'a', grade: 9 })).toBeNull();
  });
});

describe('v3 stored shape', () => {
  const v3 = (p: object) => json({ v: 3, profile: { id: 'a1', nickname: '콩이', createdAt: profile.createdAt, ...p } });

  it('stores exactly id, nickname, ageBand, createdAt (no grade, no extras)', () => {
    const stored = JSON.parse(serializeProfile({ ...mem, grade: 6, ageBand: 'adult' })) as { v: number; profile: object };
    expect(stored.v).toBe(3);
    expect(Object.keys(stored.profile).sort()).toEqual(['ageBand', 'createdAt', 'id', 'nickname']);
    expect(Object.keys((JSON.parse(serializeProfile({ ...mem, confirmGrade: true })) as { profile: object }).profile).sort()).toEqual(['ageBand', 'confirmGrade', 'createdAt', 'id', 'nickname']);
  });

  it.each(['elem-1', 'elem-6', 'middle', 'high', 'adult'] as const)('round-trips %s with the derived grade', (ageBand) => {
    const r = parseProfile(v3({ ageBand }));
    expect(r.ok && r.value.profile).toMatchObject({ ageBand, grade: ageBand === 'elem-1' ? 1 : 6 });
    expect(r.ok && r.value.migrated).toBe(false);
  });

  it.each([['elem-9'], ['teacher'], [''], [3], [null], [undefined], [{ x: 1 }], [['adult']]])('a damaged band %j falls back to elementary, never higher', (ageBand) => {
    const r = parseProfile(v3({ ageBand }));
    expect(r.ok && r.value.profile).toMatchObject({ ageBand: 'elem-3', grade: 3 });
  });

  it('a damaged band uses a valid stray grade, and ignores a stored grade next to a valid band', () => {
    expect(parseProfile(v3({ ageBand: 'nope', grade: 5 }))).toMatchObject({ ok: true, value: { profile: { ageBand: 'elem-5', grade: 5 } } });
    expect(parseProfile(v3({ ageBand: 'adult', grade: 2 }))).toMatchObject({ ok: true, value: { profile: { ageBand: 'adult', grade: 6 } } });
  });

  it('still rejects a damaged record (bad id) and an oversize id', () => {
    expect(parseProfile(v3({ ageBand: 'adult', id: '' }))).toEqual({ ok: false, reason: 'corrupt' });
    expect(parseProfile(v3({ ageBand: 'adult', id: 'x'.repeat(65) }))).toEqual({ ok: false, reason: 'corrupt' });
  });
});

describe('courseDone (ADR 0021 5절)', () => {
  const read = (courseDone: unknown) => {
    const base = JSON.parse(serializeProgress(emptyProgress())) as Record<string, unknown>;
    return parseProgress(JSON.stringify({ ...base, courseDone }));
  };
  const units = (n: number) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`u${String(i)}`, 2]));
  it('keeps valid stars, skips 0, 4, 1.5 and "2" one by one', () => {
    const r = read({ c1: { a: 1, b: 3, c: 0, d: 4, e: 1.5, f: '2' } });
    expect(r.ok && r.value.courseDone).toEqual({ c1: { a: 1, b: 3 } });
  });
  it('skips bad keys including __proto__ and keeps unknown ids', () => {
    const r = read(JSON.parse('{"__proto__":{"a":1},"Bad Id":{"a":1},"new-course":{"new-unit":2,"__proto__":3}}'));
    expect(r.ok && r.value.courseDone).toEqual({ 'new-course': { 'new-unit': 2 } });
    expect(Object.hasOwn(Object.prototype, 'a')).toBe(false);
  });
  it('limits: 8th course and 40th unit stay, 9th course and 41st unit go', () => {
    const courses = Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`c${String(i)}`, { a: 1 }]));
    const r = read(courses);
    expect(r.ok && Object.keys(r.value.courseDone ?? {})).toHaveLength(8);
    const u40 = read({ c1: units(40) });
    expect(u40.ok && Object.keys(u40.value.courseDone?.c1 ?? {})).toHaveLength(40);
    const u41 = read({ c1: units(41) });
    expect(u41.ok && Object.keys(u41.value.courseDone?.c1 ?? {})).toHaveLength(40);
    expect(u41.ok && u41.value.courseDone?.c1?.u40).toBeUndefined();
  });
  it('a non-object drops only this field; the rest of the record stays', () => {
    for (const bad of ['x', 5, [1], null]) {
      const r = read(bad);
      expect(r.ok).toBe(true);
      expect(r.ok && r.value.courseDone).toBeUndefined();
    }
  });
  it('an empty courseDone is not written; a filled one round-trips', () => {
    expect(serializeProgress({ ...emptyProgress(), courseDone: {} })).not.toContain('courseDone');
    const r = parseProgress(serializeProgress({ ...emptyProgress(), courseDone: { c1: { u1: 2 } } }));
    expect(r.ok && r.value.courseDone).toEqual({ c1: { u1: 2 } });
  });
});

describe('courseReview (word ids only)', () => {
  const read = (courseReview: unknown) => {
    const base = JSON.parse(serializeProgress(emptyProgress())) as Record<string, unknown>;
    return parseProgress(JSON.stringify({ ...base, courseReview }));
  };
  it('keeps valid ids in order and skips bad ones one by one', () => {
    const r = read(['mb1-w01', 'Bad Id', 5, '__proto__ x', 'mb1-w02', 'mb1-w01', 'x'.repeat(49), null]);
    expect(r.ok && r.value.courseReview).toEqual(['mb1-w01', 'mb1-w02']);
  });
  it('a wrong shape or an empty list drops only this field; the rest stays', () => {
    for (const bad of ['x', 5, { a: 1 }, [], [1, 2], undefined]) {
      const r = read(bad);
      expect(r.ok).toBe(true);
      expect(r.ok && r.value.courseReview).toBeUndefined();
    }
  });
  it('keeps the newest 40 (40 stay, 41 loses the oldest)', () => {
    const ids = Array.from({ length: 41 }, (_, i) => `w${String(i)}`);
    const r = read(ids);
    expect(r.ok && r.value.courseReview).toHaveLength(40);
    expect(r.ok && r.value.courseReview?.[0]).toBe('w1');
    const r40 = read(ids.slice(0, 40));
    expect(r40.ok && r40.value.courseReview?.[0]).toBe('w0');
  });
  it('serializes only when not empty and round-trips', () => {
    expect(serializeProgress({ ...emptyProgress(), courseReview: [] })).not.toContain('courseReview');
    const text = serializeProgress({ ...emptyProgress(), courseReview: ['a1'] });
    const r = parseProgress(text);
    expect(r.ok && r.value.courseReview).toEqual(['a1']);
  });
});

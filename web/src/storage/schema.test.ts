import { describe, expect, it } from 'vitest';
import {
  buildMigrationBackup,
  CREATED_AT_MAX_CHARS,
  MIGRATION_BACKUP_MAX_CHARS,
  backupKey,
  migrate1to2,
  migrationBackupKey,
  parseProfile,
  PROFILE_KEY,
  serializeProfile,
} from './schema';

const profile = { id: 'a1', nickname: '콩이', grade: 2, createdAt: '2026-11-22T00:00:00.000Z' } as const;
const json = (v: unknown) => JSON.stringify(v);

describe('parseProfile', () => {
  it('reads what serializeProfile wrote', () => {
    expect(parseProfile(serializeProfile(profile))).toEqual({ ok: true, value: { v: 2, profile, migrated: false, backup: null } });
  });

  it('is missing when the key is absent', () => {
    expect(parseProfile(null)).toEqual({ ok: false, reason: 'missing' });
  });

  it('reports a newer version without touching it', () => {
    expect(parseProfile(json({ v: 3, profile }))).toEqual({ ok: false, reason: 'newer_version' });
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
    expect(result).toEqual({ ok: true, value: { v: 2, profile, migrated: false, backup: null } });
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
        v: 2,
        migrated: true,
        profile: { ...profile, grade, confirmGrade: true },
        backup: json({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: band, createdAt: profile.createdAt } }),
      },
    });
  });

  it.each([['7-8'], [3], [null], [undefined], ['']])('turns the unknown band %j into grade 3, not corrupt', (band) => {
    expect(gradeOf(v1(band))).toBe(3);
    expect(parseProfile(v1(band))).toMatchObject({ ok: true, value: { migrated: true, profile: { confirmGrade: true } } });
  });

  it('leaves an already-v2 profile alone (no migrate, keeps its flag)', () => {
    const withFlag = { ...profile, grade: 4, confirmGrade: true };
    expect(parseProfile(json({ v: 2, profile: withFlag }))).toEqual({ ok: true, value: { v: 2, profile: withFlag, migrated: false, backup: null } });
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
    const huge = { id: 'i'.repeat(MIGRATION_BACKUP_MAX_CHARS), nickname: '콩이', grade: 4, createdAt: profile.createdAt } as const;
    expect(buildMigrationBackup({ grade: '3-4' }, huge)).toBeNull();
    expect(buildMigrationBackup(null, profile)).toBe(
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

import { describe, expect, it, vi } from 'vitest';
import { createAppStore, MAX_CORRUPT_BACKUP_CHARS } from './index';
import { changeGrade, confirmCurrentGrade } from '../lib/profile';
import { backupKey, migrationBackupKey, PARENT_KEY, PROFILE_KEY, serializeParent, serializeProfile } from './schema';

const profile = { id: 'a1', nickname: '콩이', grade: 4, ageBand: 'elem-4', createdAt: '2026-11-22T00:00:00.000Z' } as const;

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      data.set(k, v);
    }),
    removeItem: vi.fn((k: string) => {
      data.delete(k);
    }),
  };
}

describe('createAppStore', () => {
  it('starts empty on first run and saves under hanpan:v1:profile', () => {
    const storage = fakeStorage();
    const persist = vi.fn();
    const store = createAppStore(storage, { requestPersist: persist });
    expect(store.loadProfile()).toBeNull();
    expect(store.saveProfile(profile)).toEqual({ ok: true });
    expect(JSON.parse(storage.data.get(PROFILE_KEY) ?? '')).toEqual({ v: 3, profile: { id: 'a1', nickname: '콩이', ageBand: 'elem-4', createdAt: '2026-11-22T00:00:00.000Z' } });
    expect(store.loadProfile()).toEqual(profile);
    expect(createAppStore(storage).loadProfile()).toEqual(profile);
  });

  it('asks for persistent storage once, on the first successful save', () => {
    const persist = vi.fn();
    const store = createAppStore(fakeStorage(), { requestPersist: persist });
    store.saveProfile(profile);
    store.saveProfile({ ...profile, nickname: '별' });
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('backs up corrupt data, then starts fresh', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: '{broken' });
    const store = createAppStore(storage);
    expect(store.loadProfile()).toBeNull();
    expect(storage.data.get('hanpan:backup:hanpan:v1:profile')).toBe('{broken');
    expect(store.saveProfile(profile)).toEqual({ ok: true });
    expect(storage.data.get(PROFILE_KEY)).toBe(serializeProfile(profile));
  });

  it('caps corrupt backup length at MAX_CORRUPT_BACKUP_CHARS (T109)', () => {
    const exact = '{' + 'a'.repeat(MAX_CORRUPT_BACKUP_CHARS - 1);
    const exactStorage = fakeStorage({ [PROFILE_KEY]: exact });
    expect(createAppStore(exactStorage).loadProfile()).toBeNull();
    expect(exactStorage.data.get(backupKey(PROFILE_KEY))).toBe(exact);

    const over = '{' + 'b'.repeat(MAX_CORRUPT_BACKUP_CHARS + 25);
    const overStorage = fakeStorage({ [PROFILE_KEY]: over });
    expect(createAppStore(overStorage).loadProfile()).toBeNull();
    const savedBackup = overStorage.data.get(backupKey(PROFILE_KEY));
    expect(savedBackup).toHaveLength(MAX_CORRUPT_BACKUP_CHARS);
    expect(savedBackup).toBe(over.slice(0, MAX_CORRUPT_BACKUP_CHARS));
  });

  it('keeps newer-version data untouched and runs from memory', () => {
    const newer = JSON.stringify({ v: 4, profile: { id: 'z' } });
    const storage = fakeStorage({ [PROFILE_KEY]: newer });
    const store = createAppStore(storage);
    expect(store.loadProfile()).toBeNull();
    expect(store.saveProfile(profile)).toEqual({ ok: false, reason: 'read_only' });
    expect(storage.data.get(PROFILE_KEY)).toBe(newer);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(store.loadProfile()).toEqual(profile);
  });

  it('works from memory without localStorage', () => {
    const persist = vi.fn();
    const store = createAppStore(null, { requestPersist: persist });
    expect(store.loadProfile()).toBeNull();
    expect(store.saveProfile(profile)).toEqual({ ok: false, reason: 'unavailable' });
    expect(store.loadProfile()).toEqual(profile);
    expect(persist).not.toHaveBeenCalled();
  });

  it('keeps going from memory when writing fails (quota or blocked)', () => {
    const quota = fakeStorage();
    quota.setItem.mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const store = createAppStore(quota);
    expect(store.saveProfile(profile)).toEqual({ ok: false, reason: 'quota' });
    expect(store.loadProfile()).toEqual(profile);

    const blocked = fakeStorage();
    blocked.setItem.mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(createAppStore(blocked).saveProfile(profile)).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('treats a throwing getItem as no data', () => {
    const storage = fakeStorage();
    storage.getItem.mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(createAppStore(storage).loadProfile()).toBeNull();
  });
});

describe('profile v1 -> v2 on device', () => {
  const v1raw = JSON.stringify({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: '5-6', createdAt: '2026-11-22T00:00:00.000Z' } });
  const BACKUP = migrationBackupKey(PROFILE_KEY);
  const CORRUPT_BACKUP = backupKey(PROFILE_KEY);
  /** What the migration keeps: the validated v1 fields only. */
  const v1backup = JSON.stringify({ v: 1, profile: { id: 'a1', nickname: '콩이', grade: '5-6', createdAt: '2026-11-22T00:00:00.000Z' } });
  const progressRaw = JSON.stringify({
    v: 1,
    stars: 42,
    attendance: { lastDay: '2026-11-24', streak: 5, best: 7 },
    words: { dog: { c: 3, w: 1, last: '2026-11-24' } },
    days: { '2026-11-24': { plays: 2, stars: 6, correct: 9, total: 10 } },
    stickers: { 'first-star': '2026-11-23' },
  });

  it('converts, keeps the validated old fields once under the migration key and rewrites as v3', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: v1raw });
    const store = createAppStore(storage);
    expect(store.loadProfile()).toEqual({ id: 'a1', nickname: '콩이', grade: 6, ageBand: 'elem-6', createdAt: '2026-11-22T00:00:00.000Z', confirmGrade: true });
    expect(storage.data.get(BACKUP)).toBe(v1backup);
    expect(storage.data.has(CORRUPT_BACKUP)).toBe(false);
    expect(JSON.parse(storage.data.get(PROFILE_KEY) ?? '')).toMatchObject({ v: 3, profile: { ageBand: 'elem-6', confirmGrade: true } });
  });

  it('does not migrate or back up again on the next start', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: v1raw });
    createAppStore(storage).loadProfile();
    storage.data.set(BACKUP, 'sentinel');
    storage.setItem.mockClear();
    const again = createAppStore(storage).loadProfile();
    expect(again?.grade).toBe(6);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(storage.data.get(BACKUP)).toBe('sentinel');
  });

  it('keeps working from memory when the rewrite fails, and migrates again next time', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: v1raw });
    storage.setItem.mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    expect(createAppStore(storage).loadProfile()?.grade).toBe(6);
    expect(storage.data.get(PROFILE_KEY)).toBe(v1raw);
    expect(createAppStore(storage).loadProfile()?.grade).toBe(6);
  });

  it('keeps stars, attendance, words, days and stickers exactly as saved', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: v1raw, 'hanpan:v1:progress:a1': progressRaw });
    const store = createAppStore(storage);
    store.loadProfile();
    const progress = store.loadProgress('a1');
    expect(progress.stars).toBe(42);
    expect(progress.attendance).toEqual({ lastDay: '2026-11-24', streak: 5, best: 7 });
    expect(progress.words.dog).toEqual({ c: 3, w: 1, last: '2026-11-24' });
    expect(progress.days['2026-11-24']).toEqual({ plays: 2, stars: 6, correct: 9, total: 10 });
    expect(progress.stickers).toEqual({ 'first-star': '2026-11-23' });
    expect(storage.data.get('hanpan:v1:progress:a1')).toBe(progressRaw);
  });

  it('a corrupt v1 profile is backed up and treated as first run', () => {
    const bad = JSON.stringify({ v: 1, profile: { id: '', nickname: '콩이', grade: '1-2', createdAt: 'x' } });
    const storage = fakeStorage({ [PROFILE_KEY]: bad });
    expect(createAppStore(storage).loadProfile()).toBeNull();
    expect(storage.data.get(CORRUPT_BACKUP)).toBe(bad);
    expect(storage.data.has(BACKUP)).toBe(false);
  });

  it('never copies extra or oversized fields of the old record into the backup (T108)', () => {
    const noisy = JSON.stringify({
      v: 1,
      leak: 'z'.repeat(20000),
      profile: { id: 'a1', nickname: '콩이', grade: '5-6', createdAt: '2026-11-22T00:00:00.000Z', realName: '김철수', blob: 'y'.repeat(20000) },
    });
    const storage = fakeStorage({ [PROFILE_KEY]: noisy });
    createAppStore(storage).loadProfile();
    expect(storage.data.get(BACKUP)).toBe(v1backup);
    expect((storage.data.get(BACKUP) ?? '').length).toBeLessThan(512);
  });

  it('does not overwrite a migration backup that already exists', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: v1raw, [BACKUP]: 'first-backup' });
    expect(createAppStore(storage).loadProfile()?.grade).toBe(6);
    expect(storage.data.get(BACKUP)).toBe('first-backup');
    expect(JSON.parse(storage.data.get(PROFILE_KEY) ?? '')).toMatchObject({ v: 3 });
  });

  it('a later corrupt value goes to the corrupt-copy key and leaves the migration backup alone', () => {
    const storage = fakeStorage({ [PROFILE_KEY]: v1raw });
    createAppStore(storage).loadProfile();
    storage.data.set(PROFILE_KEY, '{broken');
    expect(createAppStore(storage).loadProfile()).toBeNull();
    expect(storage.data.get(CORRUPT_BACKUP)).toBe('{broken');
    expect(storage.data.get(BACKUP)).toBe(v1backup);
  });

  describe('the migration backup is deleted once the grade question is answered', () => {
    const migrated = () => {
      const storage = fakeStorage({ [PROFILE_KEY]: v1raw });
      const store = createAppStore(storage);
      const loaded = store.loadProfile();
      if (!loaded) throw new Error('profile expected');
      return { storage, store, loaded };
    };

    it('"맞아요" (confirmCurrentGrade) deletes it and keeps the grade', () => {
      const { storage, store, loaded } = migrated();
      expect(storage.data.has(BACKUP)).toBe(true);
      expect(store.saveProfile(confirmCurrentGrade(loaded))).toEqual({ ok: true });
      expect(storage.data.has(BACKUP)).toBe(false);
      expect(JSON.parse(storage.data.get(PROFILE_KEY) ?? '')).toEqual({
        v: 3,
        profile: { id: 'a1', nickname: '콩이', ageBand: 'elem-6', createdAt: '2026-11-22T00:00:00.000Z' },
      });
    });

    it('changing the grade (changeGrade) deletes it too', () => {
      const { storage, store, loaded } = migrated();
      store.saveProfile(changeGrade(loaded, 5));
      expect(storage.data.has(BACKUP)).toBe(false);
    });

    it('a save that still has the question open (confirmGrade set) keeps it', () => {
      const { storage, store, loaded } = migrated();
      store.saveProfile({ ...loaded, nickname: '별' });
      expect(storage.data.get(BACKUP)).toBe(v1backup);
    });

    it('after the next app start the question is still open, so the backup is still there until it is answered', () => {
      const { storage } = migrated();
      const restarted = createAppStore(storage);
      const loaded = restarted.loadProfile();
      expect(storage.data.get(BACKUP)).toBe(v1backup);
      if (!loaded) throw new Error('profile expected');
      restarted.saveProfile(confirmCurrentGrade(loaded));
      expect(storage.data.has(BACKUP)).toBe(false);
    });

    it('a failed save keeps the backup (nothing was answered on the device)', () => {
      const { storage, store, loaded } = migrated();
      storage.setItem.mockImplementation(() => {
        throw new DOMException('full', 'QuotaExceededError');
      });
      expect(store.saveProfile(confirmCurrentGrade(loaded))).toEqual({ ok: false, reason: 'quota' });
      expect(storage.data.get(BACKUP)).toBe(v1backup);
    });

    it('a profile that never was migrated never touches storage removal', () => {
      const storage = fakeStorage();
      const store = createAppStore(storage);
      store.saveProfile({ id: 'b1', nickname: '별', grade: 3, ageBand: 'elem-3', createdAt: '2026-11-25T00:00:00.000Z' });
      store.saveProfile({ id: 'b1', nickname: '별이', grade: 3, ageBand: 'elem-3', createdAt: '2026-11-25T00:00:00.000Z' });
      expect(storage.removeItem).not.toHaveBeenCalled();
    });

    it('works with a storage that has no removeItem (the in-memory fallback)', () => {
      const storage = fakeStorage({ [PROFILE_KEY]: v1raw });
      const bare = { getItem: storage.getItem, setItem: storage.setItem };
      const store = createAppStore(bare);
      const loaded = store.loadProfile();
      if (!loaded) throw new Error('profile expected');
      expect(store.saveProfile(confirmCurrentGrade(loaded))).toEqual({ ok: true });
    });
  });
});

describe('age band door (T166b)', () => {
  const stored = (storage: ReturnType<typeof fakeStorage>) => (JSON.parse(storage.data.get(PROFILE_KEY) ?? 'null') as { profile: { ageBand: string } }).profile.ageBand;

  it('saveProfile refuses a band that needs the parent screen, and nothing is written', () => {
    const storage = fakeStorage();
    const store = createAppStore(storage);
    store.saveProfile(profile);
    for (const band of ['middle', 'high', 'adult'] as const) {
      expect(store.saveProfile({ ...profile, ageBand: band, grade: 6 })).toEqual({ ok: false, reason: 'not_allowed' });
    }
    expect(stored(storage)).toBe('elem-4');
    expect(store.loadProfile()?.ageBand).toBe('elem-4');
  });

  it('saveProfile still allows elementary grade changes and a move back to elementary', () => {
    const storage = fakeStorage();
    const store = createAppStore(storage);
    store.saveProfile(profile);
    expect(store.saveProfile(changeGrade(profile, 6))).toEqual({ ok: true });
    expect(stored(storage)).toBe('elem-6');
  });

  it('changeAgeBand without the unlock is refused; with it only the band changes', () => {
    const storage = fakeStorage();
    const store = createAppStore(storage);
    store.saveProfile(profile);
    expect(store.changeAgeBand('adult', false)).toEqual({ ok: false, reason: 'not_allowed' });
    expect(stored(storage)).toBe('elem-4');
    const done = store.changeAgeBand('adult', true);
    expect(done).toEqual({ ok: true, profile: { id: 'a1', nickname: '콩이', grade: 6, ageBand: 'adult', createdAt: profile.createdAt } });
    expect(JSON.parse(storage.data.get(PROFILE_KEY) ?? '')).toEqual({ v: 3, profile: { id: 'a1', nickname: '콩이', ageBand: 'adult', createdAt: profile.createdAt } });
  });

  it('changeAgeBand with no saved profile is refused', () => {
    expect(createAppStore(fakeStorage()).changeAgeBand('middle', true)).toEqual({ ok: false, reason: 'not_allowed' });
  });

  it('once on a higher band, saveProfile may keep it or go back down, but not jump to another locked move', () => {
    const storage = fakeStorage();
    const store = createAppStore(storage);
    store.saveProfile(profile);
    store.changeAgeBand('middle', true);
    expect(store.saveProfile({ ...profile, ageBand: 'middle', grade: 6, nickname: '별' })).toEqual({ ok: true });
    expect(store.saveProfile({ ...profile, ageBand: 'adult', grade: 6 })).toEqual({ ok: false, reason: 'not_allowed' });
    expect(store.saveProfile(profile)).toEqual({ ok: true });
  });
});

describe('new profile door (legal 2026-12-12)', () => {
  const pin = { salt: 'a'.repeat(32), hash: 'b'.repeat(64), iterations: 100000, setOn: '2026-11-20' };
  const withPin = () => fakeStorage({ [PARENT_KEY]: serializeParent({ pin }) });
  const high = { ...profile, ageBand: 'high', grade: 6 } as const;
  const adult = { ...profile, ageBand: 'adult', grade: 6 } as const;

  it('on a device with a parent password, middle/high/adult need the confirmation; nothing is written without it', () => {
    for (const p of [{ ...high, ageBand: 'middle' }, high, adult] as const) {
      const storage = withPin();
      const store = createAppStore(storage);
      expect(store.createProfile(p, false)).toEqual({ ok: false, reason: 'not_allowed' });
      expect(store.loadProfile()).toBeNull();
      expect(storage.data.has(PROFILE_KEY)).toBe(false);
      expect(store.createProfile(p, true)).toEqual({ ok: true });
      expect(store.loadProfile()?.ageBand).toBe(p.ageBand);
    }
  });

  it('saveProfile cannot be used to get around it (no saved profile, parent password present)', () => {
    const storage = withPin();
    const store = createAppStore(storage);
    for (const p of [{ ...high, ageBand: 'middle' }, high, adult] as const) {
      expect(store.saveProfile(p)).toEqual({ ok: false, reason: 'not_allowed' });
    }
    expect(store.loadProfile()).toBeNull();
    expect(storage.data.has(PROFILE_KEY)).toBe(false);
  });

  it('elementary profiles are never asked, with or without a parent password', () => {
    expect(createAppStore(withPin()).createProfile(profile, false)).toEqual({ ok: true });
    expect(createAppStore(withPin()).saveProfile(profile)).toEqual({ ok: true });
    expect(createAppStore(fakeStorage()).createProfile(profile, false)).toEqual({ ok: true });
  });

  it('a device with no parent password yet (first setup) is not asked for any band', () => {
    for (const p of [high, adult]) {
      expect(createAppStore(fakeStorage()).createProfile(p, false)).toEqual({ ok: true });
    }
  });

  it('over a saved profile createProfile follows the usual rules (no band jump without the unlock)', () => {
    const store = createAppStore(withPin());
    store.saveProfile(profile);
    expect(store.createProfile(adult, true)).toEqual({ ok: false, reason: 'not_allowed' });
    expect(store.loadProfile()?.ageBand).toBe('elem-4');
  });
});

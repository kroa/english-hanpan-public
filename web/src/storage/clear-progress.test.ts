import { describe, expect, it, vi } from 'vitest';
import { EMPTY_USAGE } from '../lib/access/dailyPlays';
import { emptyProgress, type Progress } from '../lib/learning';
import type { Profile } from '../lib/profile';
import { createAppStore } from './index';
import { PARENT_KEY, PROFILE_KEY, progressKey, serializeParent, serializeProfile, serializeProgress, serializeUsage, usageKey } from './schema';

const profile: Profile = { id: 'p1', nickname: '콩이', grade: 3, ageBand: 'elem-3', createdAt: '2026-11-22T00:00:00.000Z' };
const rich: Progress = {
  ...emptyProgress(),
  stars: 40,
  attendance: { lastDay: '2026-12-01', streak: 3, best: 5 },
  words: { dog: { c: 2, w: 0, last: '2026-12-01', first: '2026-12-01' } },
  days: { '2026-12-01': { plays: 2, stars: 6, correct: 8, total: 10 } },
  stickers: { 'first-star': '2026-11-30' },
  items: { 'head-ribbon': '2026-11-30' },
};

function fakeStorage(initial: Record<string, string>) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      data.set(k, v);
    }),
  };
}

describe('AppStore.clearProgress (PR4, 학습 기록 지우기)', () => {
  it('empties this profile record and its plays; profile, parent record and other profiles stay', () => {
    const storage = fakeStorage({
      [PROFILE_KEY]: serializeProfile(profile),
      [progressKey('p1')]: serializeProgress(rich),
      [usageKey('p1')]: serializeUsage({ day: '2026-12-01', plays: 3 }),
      [progressKey('p2')]: serializeProgress(rich),
      [PARENT_KEY]: serializeParent({ resetAt: 5 }),
    });
    const store = createAppStore(storage);
    expect(store.loadProgress('p1').stars).toBe(40);
    expect(store.clearProgress('p1')).toEqual({ progress: { ok: true }, usage: { ok: true } });
    expect(store.loadProgress('p1')).toEqual(emptyProgress());
    expect(store.loadUsage('p1')).toEqual(EMPTY_USAGE);
    expect(JSON.parse(storage.data.get(progressKey('p1')) ?? '{}')).toEqual({ v: 1, ...emptyProgress() });
    expect(store.loadProgress('p2').stars).toBe(40);
    expect(store.loadProfile()).toEqual(profile);
    expect(store.loadParent()).toEqual({ resetAt: 5 });
  });

  it('clearing an already empty profile is harmless and idempotent', () => {
    const store = createAppStore(fakeStorage({}));
    store.clearProgress('p1');
    store.clearProgress('p1');
    expect(store.loadProgress('p1')).toEqual(emptyProgress());
  });

  it('works from memory without device storage', () => {
    const store = createAppStore(null);
    store.saveProgress('p1', rich);
    expect(store.clearProgress('p1').progress).toEqual({ ok: false, reason: 'unavailable' });
    expect(store.loadProgress('p1')).toEqual(emptyProgress());
  });
});

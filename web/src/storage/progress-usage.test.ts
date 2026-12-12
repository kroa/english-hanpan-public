import { describe, expect, it, vi } from 'vitest';
import { EMPTY_USAGE, recordPlayFinished } from '../lib/access/dailyPlays';
import { emptyProgress, type Progress } from '../lib/learning';
import { createAppStore } from './index';
import {
  parseProgress,
  parseUsage,
  progressKey,
  serializeProgress,
  serializeUsage,
  usageKey,
} from './schema';

const json = (v: unknown) => JSON.stringify(v);
const progress: Progress = {
  stars: 12,
  attendance: { lastDay: '2026-11-22', streak: 2, best: 5 },
  words: { dog: { c: 3, w: 1, last: '2026-11-22' }, 'ice-cream': { c: 0, w: 2, last: '2026-11-21' } },
  days: { '2026-11-22': { plays: 2, stars: 5, correct: 7, total: 10 } },
};

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    data,
    getItem: vi.fn((k: string) => data.get(k) ?? null),
    setItem: vi.fn((k: string, v: string) => {
      data.set(k, v);
    }),
  };
}

describe('keys (ADR 0009 4절, per profile)', () => {
  it('progress and usage keys carry the profile id', () => {
    expect(progressKey('p1')).toBe('hanpan:v1:progress:p1');
    expect(usageKey('p1')).toBe('hanpan:v1:usage:p1');
  });
});

describe('parseProgress', () => {
  it('round-trips with the v envelope', () => {
    const raw = serializeProgress(progress);
    expect(JSON.parse(raw)).toEqual({ v: 1, ...progress });
    expect(parseProgress(raw)).toEqual({ ok: true, value: progress });
    expect(parseProgress(serializeProgress(emptyProgress()))).toEqual({ ok: true, value: emptyProgress() });
  });

  it('round-trips the optional `first` and `g` fields', () => {
    const withNew: Progress = {
      ...progress,
      words: { dog: { c: 3, w: 1, last: '2026-11-22', first: '2026-11-20' } },
      days: { '2026-11-22': { plays: 2, stars: 5, correct: 7, total: 10, g: { listen: { p: 1, c: 4, t: 5 }, spelling: { p: 2, c: 3, t: 5 } } } },
    };
    expect(parseProgress(serializeProgress(withNew))).toEqual({ ok: true, value: withNew });
  });

  it('a wrong `first` or `g` drops only that field, never the record', () => {
    const day = { plays: 2, stars: 5, correct: 7, total: 10 };
    const word = { c: 3, w: 1, last: '2026-11-22' };
    const bad = (words: unknown, days: unknown) => parseProgress(json({ ...base, words, days }));
    const wrongFirst = [20261122, '2026-02-30', 'x', null, {}];
    for (const first of wrongFirst) {
      expect(bad({ dog: { ...word, first } }, { '2026-11-22': day })).toEqual({
        ok: true,
        value: { ...progress, words: { dog: word } },
      });
    }
    const wrongG: unknown[] = [
      'x',
      [],
      null,
      { quiz: { p: 1, c: 1, t: 1 } }, // unknown game id
      { listen: { p: 1, c: 6, t: 5 } }, // c > t
      { listen: { p: 3, c: 1, t: 5 } }, // p > day plays
      { listen: { p: -1, c: 0, t: 0 } },
      { listen: { p: 1.5, c: 0, t: 1 } },
      { listen: { p: 1, c: 1 } },
      { listen: 'x' },
      { listen: { p: 1, c: 1, t: 1 }, spelling: { p: 1, c: 9, t: 1 } }, // one bad entry drops all of g
    ];
    for (const g of wrongG) {
      expect(bad({ dog: word }, { '2026-11-22': { ...day, g } })).toEqual({
        ok: true,
        value: { ...progress, words: { dog: word } },
      });
    }
    // The boundary itself is fine: p equals the day's plays, c equals t.
    const edge = bad({ dog: word }, { '2026-11-22': { ...day, g: { listen: { p: 2, c: 5, t: 5 } } } });
    expect(edge).toMatchObject({ ok: true });
  });

  it('a wrong `first`/`g` does not hide a corrupt required field', () => {
    expect(parseProgress(json({ ...base, days: { '2026-11-22': { plays: 1, stars: 1, correct: 9, total: 2, g: {} } } }))).toEqual({
      ok: false,
      reason: 'corrupt',
    });
  });

  it('round-trips finished conversations (scene, best stars, day only)', () => {
    const withTalks: Progress = { ...progress, talks: { 'g3-hello': { best: 1, last: '2026-11-22' } } };
    expect(parseProgress(serializeProgress(withTalks))).toEqual({ ok: true, value: withTalks });
    const best3: Progress = { ...progress, talks: { 'g3-hello': { best: 3, last: '2026-11-22' } } };
    expect(parseProgress(serializeProgress(best3))).toEqual({ ok: true, value: best3 });
  });

  it('missing / newer version', () => {
    expect(parseProgress(null)).toEqual({ ok: false, reason: 'missing' });
    expect(parseProgress(json({ v: 2, anything: 1 }))).toEqual({ ok: false, reason: 'newer_version' });
  });

  const base = { v: 1, ...progress };
  it.each([
    ['not JSON', '{'],
    ['array', '[]'],
    ['no version', json(progress)],
    ['version 0', json({ ...base, v: 0 })],
    ['negative stars', json({ ...base, stars: -1 })],
    ['fractional stars', json({ ...base, stars: 1.5 })],
    ['no attendance', json({ ...base, attendance: undefined })],
    ['bad lastDay', json({ ...base, attendance: { lastDay: 'today', streak: 0, best: 0 } })],
    ['streak above best', json({ ...base, attendance: { lastDay: null, streak: 3, best: 2 } })],
    ['words as array', json({ ...base, words: [] })],
    ['word stat negative', json({ ...base, words: { dog: { c: -1, w: 0, last: '2026-11-22' } } })],
    ['word stat bad day', json({ ...base, words: { dog: { c: 1, w: 0, last: '2026-13-01' } } })],
    ['empty word id', json({ ...base, words: { '': { c: 1, w: 0, last: '2026-11-22' } } })],
    ['day key not a date', json({ ...base, days: { yesterday: { plays: 1, stars: 1, correct: 1, total: 1 } } })],
    ['correct above total', json({ ...base, days: { '2026-11-22': { plays: 1, stars: 1, correct: 6, total: 5 } } })],
    ['day stat missing field', json({ ...base, days: { '2026-11-22': { plays: 1, stars: 1, correct: 1 } } })],
    ['talks as array', json({ ...base, talks: [] })],
    ['talk best 0', json({ ...base, talks: { 'g3-hello': { best: 0, last: '2026-11-22' } } })],
    ['talk best 4', json({ ...base, talks: { 'g3-hello': { best: 4, last: '2026-11-22' } } })],
    ['talk bad day', json({ ...base, talks: { 'g3-hello': { best: 2, last: 'today' } } })],
    ['talk missing day', json({ ...base, talks: { 'g3-hello': { best: 2 } } })],
  ])('is corrupt for %s', (_label, raw) => {
    expect(parseProgress(raw)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('a "__proto__" word key stays plain data', () => {
    const raw = '{"v":1,"stars":0,"attendance":{"lastDay":null,"streak":0,"best":0},"words":{"__proto__":{"c":1,"w":0,"last":"2026-11-22"}},"days":{}}';
    const result = parseProgress(raw);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(Object.getPrototypeOf(result.value.words)).toBe(Object.prototype);
    expect(Object.keys(result.value.words)).toEqual(['__proto__']);
  });

  it('keeps an optional lastPackId and rejects a bad one', () => {
    expect(parseProgress(json({ ...base, lastPackId: 'g1-animals' }))).toEqual({
      ok: true,
      value: { ...progress, lastPackId: 'g1-animals' },
    });
    expect(parseProgress(json({ ...base, lastPackId: 3 }))).toEqual({ ok: false, reason: 'corrupt' });
    expect(parseProgress(json({ ...base, lastPackId: '' }))).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('drops extra keys inside a talk entry (only best and last are kept)', () => {
    const raw = json({ ...base, talks: { 'g3-hello': { best: 2, last: '2026-11-22', chosen: 'x' } } });
    expect(parseProgress(raw)).toEqual({ ok: true, value: { ...progress, talks: { 'g3-hello': { best: 2, last: '2026-11-22' } } } });
  });

  it('drops unknown extra fields', () => {
    expect(parseProgress(json({ ...base, realName: 'x' }))).toEqual({ ok: true, value: progress });
  });
});

describe('parseUsage', () => {
  it('round-trips { v, day, plays }', () => {
    const raw = serializeUsage({ day: '2026-11-22', plays: 2 });
    expect(JSON.parse(raw)).toEqual({ v: 1, day: '2026-11-22', plays: 2 });
    expect(parseUsage(raw)).toEqual({ ok: true, value: { day: '2026-11-22', plays: 2 } });
  });

  it.each([
    ['not JSON', 'x'],
    ['no day', json({ v: 1, plays: 1 })],
    ['empty day', json({ v: 1, day: '', plays: 0 })],
    ['bad day', json({ v: 1, day: '2026-02-30', plays: 1 })],
    ['negative plays', json({ v: 1, day: '2026-11-22', plays: -1 })],
    ['plays as string', json({ v: 1, day: '2026-11-22', plays: '2' })],
  ])('is corrupt for %s', (_label, raw) => {
    expect(parseUsage(raw)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('missing / newer version', () => {
    expect(parseUsage(null)).toEqual({ ok: false, reason: 'missing' });
    expect(parseUsage(json({ v: 3, day: 'x' }))).toEqual({ ok: false, reason: 'newer_version' });
  });
});

describe('AppStore progress and usage', () => {
  const NOON = new Date('2026-11-22T03:00:00Z');

  it('starts empty, saves under the profile keys, and reloads', () => {
    const storage = fakeStorage();
    const store = createAppStore(storage);
    expect(store.loadProgress('p1')).toEqual(emptyProgress());
    expect(store.loadUsage('p1')).toEqual(EMPTY_USAGE);
    expect(store.saveProgress('p1', progress)).toEqual({ ok: true });
    const usage = recordPlayFinished(EMPTY_USAGE, NOON);
    expect(store.saveUsage('p1', usage)).toEqual({ ok: true });
    expect(storage.data.get('hanpan:v1:progress:p1')).toBe(serializeProgress(progress));
    expect(storage.data.get('hanpan:v1:usage:p1')).toBe(serializeUsage(usage));

    const reopened = createAppStore(storage);
    expect(reopened.loadProgress('p1')).toEqual(progress);
    expect(reopened.loadUsage('p1')).toEqual({ day: '2026-11-22', plays: 1 });
  });

  it('keeps profiles apart', () => {
    const storage = fakeStorage();
    const store = createAppStore(storage);
    store.saveUsage('a', { day: '2026-11-22', plays: 3 });
    store.saveProgress('a', progress);
    expect(store.loadUsage('b')).toEqual(EMPTY_USAGE);
    expect(store.loadProgress('b')).toEqual(emptyProgress());
  });

  it('corrupt data: backed up once, then starts fresh', () => {
    const storage = fakeStorage({ 'hanpan:v1:progress:p1': '{bad', 'hanpan:v1:usage:p1': json({ v: 1, day: 'x', plays: 1 }) });
    const store = createAppStore(storage);
    expect(store.loadProgress('p1')).toEqual(emptyProgress());
    expect(store.loadUsage('p1')).toEqual(EMPTY_USAGE);
    expect(storage.data.get('hanpan:backup:hanpan:v1:progress:p1')).toBe('{bad');
    expect(storage.data.get('hanpan:backup:hanpan:v1:usage:p1')).toBe(json({ v: 1, day: 'x', plays: 1 }));
    expect(store.saveProgress('p1', progress)).toEqual({ ok: true });
    expect(store.loadProgress('p1')).toEqual(progress);
  });

  it('newer version: left untouched, runs from memory for the session', () => {
    const newer = json({ v: 2, day: '2026-11-22', plays: 9 });
    const storage = fakeStorage({ 'hanpan:v1:usage:p1': newer });
    const store = createAppStore(storage);
    expect(store.loadUsage('p1')).toEqual(EMPTY_USAGE);
    expect(store.saveUsage('p1', { day: '2026-11-22', plays: 1 })).toEqual({ ok: false, reason: 'read_only' });
    expect(storage.data.get('hanpan:v1:usage:p1')).toBe(newer);
    expect(storage.setItem).not.toHaveBeenCalled();
    expect(store.loadUsage('p1')).toEqual({ day: '2026-11-22', plays: 1 });
  });

  it('without storage or on quota errors: keeps going from memory', () => {
    const none = createAppStore(null);
    expect(none.saveUsage('p1', { day: '2026-11-22', plays: 1 })).toEqual({ ok: false, reason: 'unavailable' });
    expect(none.loadUsage('p1')).toEqual({ day: '2026-11-22', plays: 1 });

    const quota = fakeStorage();
    quota.setItem.mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    const store = createAppStore(quota);
    expect(store.saveProgress('p1', progress)).toEqual({ ok: false, reason: 'quota' });
    expect(store.loadProgress('p1')).toEqual(progress);
  });

  it('reading throws (blocked storage): treated as missing', () => {
    const blocked = fakeStorage();
    blocked.getItem.mockImplementation(() => {
      throw new Error('SecurityError');
    });
    expect(createAppStore(blocked).loadUsage('p1')).toEqual(EMPTY_USAGE);
  });

  it('asks for persistent storage once across all keys', () => {
    const persist = vi.fn();
    const store = createAppStore(fakeStorage(), { requestPersist: persist });
    store.saveUsage('p1', { day: '2026-11-22', plays: 1 });
    store.saveProgress('p1', progress);
    expect(persist).toHaveBeenCalledTimes(1);
  });
});

import { describe, expect, it, vi } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { createAppStore } from './index';
import { PROGRESS_VERSION, parseProgress, progressKey, serializeProgress } from './schema';

/** ADR 0018 9절: the optional `dictMode` field. Only 'keyboard'; anything else drops only that field, never the record. */
const base = { v: 1, stars: 3, attendance: { lastDay: '2026-12-01', streak: 1, best: 1 }, words: {}, days: {}, game: 'dictation', stickers: { 'first-game': '2026-12-01' } };
const parsed = (dictMode: unknown) => parseProgress(JSON.stringify({ ...base, dictMode }));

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

describe('parseProgress: dictMode', () => {
  it('round-trips the keyboard choice', () => {
    const p: Progress = { ...emptyProgress(), dictMode: 'keyboard' };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });

  it('records without it parse without it (handwriting)', () => {
    const r = parseProgress(JSON.stringify(base));
    expect(r.ok && 'dictMode' in r.value).toBe(false);
  });

  it.each([
    ['another mode', 'ink'],
    ['an upper-case value', 'KEYBOARD'],
    ['a huge string', 'k'.repeat(100_000)],
    ['a number', 1],
    ['true', true],
    ['an object', { mode: 'keyboard' }],
    ['an array', ['keyboard']],
    ['null', null],
    ['an empty string', ''],
  ])('drops only the field for %s, keeping the other fields', (_, dictMode) => {
    const r = parsed(dictMode);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect('dictMode' in r.value).toBe(false);
      expect(r.value.stars).toBe(3);
      expect(r.value.game).toBe('dictation');
      expect(r.value.stickers).toEqual({ 'first-game': '2026-12-01' });
    }
  });

  it('does not change the schema version', () => {
    expect(PROGRESS_VERSION).toBe(1);
    expect(JSON.parse(serializeProgress({ ...emptyProgress(), dictMode: 'keyboard' }))).toMatchObject({ v: 1, dictMode: 'keyboard' });
  });
});

describe('AppStore.setDictMode', () => {
  it('saves the choice and keeps every other field; null takes it away again', () => {
    const rich: Progress = { ...emptyProgress(), stars: 12, game: 'dictation', review: ['s3-001'] };
    const storage = fakeStorage({ [progressKey('p1')]: serializeProgress(rich) });
    const store = createAppStore(storage);
    expect(store.setDictMode('p1', 'keyboard')).toEqual({ ok: true });
    expect(store.loadProgress('p1')).toEqual({ ...rich, dictMode: 'keyboard' });
    expect(parseProgress(storage.data.get(progressKey('p1')) ?? null)).toEqual({ ok: true, value: { ...rich, dictMode: 'keyboard' } });
    store.setDictMode('p1', null);
    expect(store.loadProgress('p1')).toEqual(rich);
    expect(storage.data.get(progressKey('p1'))).not.toContain('dictMode');
  });

  it('two profiles never mix', () => {
    const store = createAppStore(fakeStorage());
    store.setDictMode('p1', 'keyboard');
    expect(store.loadProgress('p1').dictMode).toBe('keyboard');
    expect(store.loadProgress('p2').dictMode).toBeUndefined();
  });

  it('a later reload reads the saved choice', () => {
    const storage = fakeStorage();
    createAppStore(storage).setDictMode('p1', 'keyboard');
    expect(createAppStore(storage).loadProgress('p1').dictMode).toBe('keyboard');
  });

  it('"학습 기록 지우기" takes the choice away with the rest', () => {
    const store = createAppStore(fakeStorage());
    store.setDictMode('p1', 'keyboard');
    store.clearProgress('p1');
    expect(store.loadProgress('p1').dictMode).toBeUndefined();
  });
});

import { describe, expect, it, vi } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { UNSEEN_MAX } from '../lib/stickers';
import { createAppStore } from './index';
import { backupKey, parseProgress, progressKey, serializeProgress } from './schema';

/** T16 optional progress fields `stickers` and `unseen` (ADR 0009 T16 개정 메모). */
const base = { v: 1, stars: 3, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {} };
const raw = (extra: Record<string, unknown>) => JSON.stringify({ ...base, ...extra });
const parsed = (extra: Record<string, unknown>) => parseProgress(raw(extra));

describe('parseProgress: stickers and unseen', () => {
  it('round-trips both fields, emoji-free ids and KST days only', () => {
    const p: Progress = {
      ...emptyProgress(),
      stickers: { 'first-game': '2026-11-22', 'streak-3': '2026-11-24' },
      unseen: ['streak-3'],
    };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });

  it('records without the fields (older data) parse without them', () => {
    const result = parsed({});
    expect(result.ok && 'stickers' in result.value).toBe(false);
    expect(result.ok && 'unseen' in result.value).toBe(false);
  });

  it.each([
    ['stickers not an object', { stickers: ['first-game'] }],
    ['a bad id', { stickers: { 'First Game': '2026-11-22' } }],
    ['an id over 32 chars', { stickers: { ['a'.repeat(33)]: '2026-11-22' } }],
    ['a day that is not YYYY-MM-DD', { stickers: { 'first-game': '22/11/2026' } }],
    ['a day that is a number', { stickers: { 'first-game': 20261122 } }],
    ['unseen not an array', { stickers: {}, unseen: 'first-game' }],
    ['unseen with a duplicate', { stickers: { 'first-game': '2026-11-22' }, unseen: ['first-game', 'first-game'] }],
    ['unseen with a non-string', { stickers: {}, unseen: [1] }],
    ['unseen over the limit', { stickers: {}, unseen: Array.from({ length: UNSEEN_MAX + 1 }, (_, i) => `s-${i}`) }],
  ])('%s → corrupt (whole record, no half recovery)', (_name, extra) => {
    expect(parsed(extra)).toEqual({ ok: false, reason: 'corrupt' });
  });

  it('drops unseen ids that are not in stickers (normalised, not corrupt)', () => {
    const result = parsed({ stickers: { 'first-game': '2026-11-22' }, unseen: ['first-game', 'streak-3'] });
    expect(result.ok && result.value.unseen).toEqual(['first-game']);
    const noStickers = parsed({ unseen: ['streak-3'] });
    expect(noStickers.ok && noStickers.value.unseen).toEqual([]);
  });

  it('keeps unknown but well-formed sticker ids (the catalog decides what counts)', () => {
    const result = parsed({ stickers: { 'tr-acorn': '2026-11-22', 'future-1': '2026-11-23' } });
    expect(result.ok && result.value.stickers).toEqual({ 'tr-acorn': '2026-11-22', 'future-1': '2026-11-23' });
  });

  it('a "__proto__" sticker key stays plain data and is rejected by the id rule', () => {
    expect(parseProgress(`{"v":1,"stars":0,"attendance":{"lastDay":null,"streak":0,"best":0},"words":{},"days":{},"stickers":{"__proto__":"2026-11-22"}}`)).toEqual({
      ok: false,
      reason: 'corrupt',
    });
  });

  it('extra keys at the top level are dropped', () => {
    const result = parsed({ stickers: { 'first-game': '2026-11-22' }, seenAt: { 'first-game': 1 } });
    expect(result.ok && 'seenAt' in result.value).toBe(false);
  });
});

describe('AppStore with broken sticker data', () => {
  it('corrupt sticker data: backed up, the app starts from an empty record and keeps working', () => {
    const key = progressKey('p1');
    const bad = raw({ stickers: { 'first-game': 'yesterday' } });
    const data = new Map([[key, bad]]);
    const storage = { getItem: vi.fn((k: string) => data.get(k) ?? null), setItem: vi.fn((k: string, v: string) => data.set(k, v)) };
    const store = createAppStore(storage);
    expect(store.loadProgress('p1')).toEqual(emptyProgress());
    expect(data.get(backupKey(key))).toBe(bad);
    expect(store.saveProgress('p1', { ...emptyProgress(), stickers: { 'first-game': '2026-11-24' } })).toEqual({ ok: true });
    expect(parseProgress(data.get(key) ?? null)).toMatchObject({ ok: true, value: { stickers: { 'first-game': '2026-11-24' } } });
  });
});

import { describe, expect, it } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { parseProgress, serializeProgress } from './schema';

/** ADR 0013 4절: the optional `treasure` field. A wrong shape drops only that field, never the record. */
const base = { v: 1, stars: 3, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-22' } };
const parsed = (extra: Record<string, unknown>) => parseProgress(JSON.stringify({ ...base, ...extra }));

describe('parseProgress: treasure', () => {
  it('round-trips', () => {
    const p: Progress = { ...emptyProgress(), treasure: { day: '2026-11-22', boxes: 2, pending: 1 } };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });
  it('records without it parse without it', () => {
    const r = parsed({});
    expect(r.ok && 'treasure' in r.value).toBe(false);
  });
  it.each([
    ['not an object', 'x'],
    ['an array', [1, 2, 3]],
    ['a bad day', { day: '2026-02-30', boxes: 1, pending: 1 }],
    ['negative boxes', { day: '2026-11-22', boxes: -1, pending: 0 }],
    ['fractional pending', { day: '2026-11-22', boxes: 0, pending: 0.5 }],
    ['a string count', { day: '2026-11-22', boxes: '1', pending: 0 }],
    ['a missing key', { day: '2026-11-22', boxes: 1 }],
  ])('drops only the field when %s, keeping stars and stickers', (_, treasure) => {
    const r = parsed({ treasure });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect('treasure' in r.value).toBe(false);
      expect(r.value.stars).toBe(3);
      expect(r.value.stickers).toEqual({ 'first-game': '2026-11-22' });
    }
  });
  it('cuts counts above the limits down to them', () => {
    const r = parsed({ treasure: { day: '2026-11-22', boxes: 99, pending: 50 } });
    expect(r.ok && r.value.treasure).toEqual({ day: '2026-11-22', boxes: 3, pending: 3 });
  });
});

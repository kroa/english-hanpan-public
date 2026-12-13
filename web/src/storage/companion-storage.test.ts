import { describe, expect, it } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { ITEMS_MAX, parseProgress, serializeProgress } from './schema';

const base = { v: 1, stars: 7, attendance: { lastDay: '2026-12-01', streak: 1, best: 1 }, words: {}, days: {} };
const parsed = (extra: Record<string, unknown>) => {
  const r = parseProgress(JSON.stringify({ ...base, ...extra }));
  if (!r.ok) throw new Error('record was rejected');
  return r.value;
};

describe('ADR 0023: pal-visit marker and companion outfit keys', () => {
  it('round-trips pal-visit and the three companion keys', () => {
    const p: Progress = {
      ...emptyProgress(),
      items: { 'pal-visit': '2026-12-14', 'pal-hat': '2026-12-01' },
      outfit: { head: 'head-ribbon', palHead: 'pal-hat' },
    };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });
  it('drops only a pal-visit with a bad date', () => {
    const v = parsed({ items: { 'pal-visit': '2026-02-30', 'pal-hat': '2026-12-01' } });
    expect(v.items).toEqual({ 'pal-hat': '2026-12-01' });
  });
  it('cuts the 129th item', () => {
    const items = Object.fromEntries(Array.from({ length: ITEMS_MAX + 1 }, (_, i) => [`item-${String(i)}`, '2026-12-01']));
    expect(Object.keys(parsed({ items }).items ?? {})).toHaveLength(ITEMS_MAX);
  });
  it('drops a companion slot whose value is not a known pal item for that slot, other slots stay', () => {
    const v = parsed({ outfit: { head: 'head-ribbon', palHead: 'head-ribbon', palNeck: 'pal-hat', palHand: 'pal-ball' } });
    expect(v.outfit).toEqual({ head: 'head-ribbon', palHand: 'pal-ball' });
  });
  it('drops a non-string or unknown pal value and keeps the four old slots unchanged', () => {
    const v = parsed({ outfit: { head: 'a-b', face: 'c-d', neck: 'e-f', hand: 'g-h', palHead: 5, palNeck: 'pal-nope' } });
    expect(v.outfit).toEqual({ head: 'a-b', face: 'c-d', neck: 'e-f', hand: 'g-h' });
  });
});

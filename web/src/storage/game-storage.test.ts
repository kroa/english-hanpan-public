import { describe, expect, it } from 'vitest';
import { emptyProgress, type Progress } from '../lib/learning';
import { parseProgress, serializeProgress } from './schema';

/** ADR 0013 4절: the optional `game` field. A wrong value drops only that field, never the record. */
const base = { v: 1, stars: 3, attendance: { lastDay: '2026-11-22', streak: 1, best: 1 }, words: {}, days: {}, stickers: { 'first-game': '2026-11-22' } };
const parsed = (game: unknown) => parseProgress(JSON.stringify({ ...base, game }));

describe('parseProgress: game', () => {
  it('round-trips a known game', () => {
    const p: Progress = { ...emptyProgress(), game: 'spelling' };
    expect(parseProgress(serializeProgress(p))).toEqual({ ok: true, value: p });
  });
  it('records without it parse without it', () => {
    const r = parseProgress(JSON.stringify(base));
    expect(r.ok && 'game' in r.value).toBe(false);
  });
  it.each([
    ['an unknown id', 'chess'],
    ['a huge string', 'x'.repeat(100_000)],
    ['a number', 7],
    ['an object', { id: 'spelling' }],
    ['an array', ['spelling']],
    ['null', null],
    ['an empty string', ''],
  ])('drops only the field for %s, keeping stars and stickers', (_, game) => {
    const r = parsed(game);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect('game' in r.value).toBe(false);
      expect(r.value.stars).toBe(3);
      expect(r.value.stickers).toEqual({ 'first-game': '2026-11-22' });
    }
  });
});

import { describe, expect, it } from 'vitest';
import { applyAttendance } from '../lib/attendance';
import type { Attendance } from '../lib/learning';
import { emptyProgress } from '../lib/learning';
import { createAppStore } from './index';
import { parseProgress, serializeProgress } from './schema';

const at = (iso: string) => new Date(iso);
const att = (lastDay: string | null, streak: number, best: number): Attendance => ({ lastDay, streak, best });

describe('attendance storage round trip', () => {
  it('survives serialize/parse after a streak', () => {
    const p = { ...emptyProgress(), attendance: applyAttendance(att('2026-11-22', 2, 2), at('2026-11-23T03:00:00Z')) };
    const r = parseProgress(serializeProgress(p));
    expect(r.ok && r.value.attendance).toEqual(att('2026-11-23', 3, 3));
  });
  it('corrupt attendance is rejected; extra keys inside attendance are dropped', () => {
    const base = JSON.parse(serializeProgress(emptyProgress())) as Record<string, unknown>;
    const bad = (attendance: unknown) => parseProgress(JSON.stringify({ ...base, attendance }));
    expect(bad({ lastDay: '2026-02-30', streak: 1, best: 1 }).ok).toBe(false);
    expect(bad({ lastDay: '2026-11-22', streak: 3, best: 2 }).ok).toBe(false);
    expect(bad({ lastDay: '2026-11-22', streak: -1, best: 2 }).ok).toBe(false);
    const extra = bad({ lastDay: '2026-11-22', streak: 1, best: 2, name: 'x' });
    expect(extra.ok && extra.value.attendance).toEqual(att('2026-11-22', 1, 2));
  });
});

describe('attendance per profile', () => {
  it('two profile ids keep separate attendance, also after a reload', () => {
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => {
        data.set(k, v);
      },
    };
    const store = createAppStore(storage);
    const a = { ...emptyProgress(), attendance: att('2026-11-22', 4, 6) };
    const b = { ...emptyProgress(), attendance: att('2026-11-20', 1, 1) };
    expect(store.saveProgress('kid-a', a)).toEqual({ ok: true });
    expect(store.saveProgress('kid-b', b)).toEqual({ ok: true });
    const again = createAppStore(storage);
    expect(again.loadProgress('kid-a').attendance).toEqual(att('2026-11-22', 4, 6));
    expect(again.loadProgress('kid-b').attendance).toEqual(att('2026-11-20', 1, 1));
    // a new attendance for one profile leaves the other alone
    again.saveProgress('kid-b', { ...b, attendance: applyAttendance(b.attendance, at('2026-11-22T03:00:00Z')) });
    expect(again.loadProgress('kid-a').attendance).toEqual(att('2026-11-22', 4, 6));
    expect(again.loadProgress('kid-b').attendance).toEqual(att('2026-11-22', 1, 1));
    expect(again.loadProgress('kid-c').attendance).toEqual(emptyProgress().attendance);
  });
});

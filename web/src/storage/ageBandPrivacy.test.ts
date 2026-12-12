import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { canChangeAgeBand, parseAgeBand } from '../lib/ageBand';
import { levelFromStars } from '../lib/level';
import { createProfile } from '../lib/profile';
import { createAppStore } from '.';
import { parseProfile, serializeProfile } from './schema';

afterEach(() => vi.restoreAllMocks());

describe('ageBand never leaves the device', () => {
  it('makes no network call while reading, writing and changing the band', () => {
    const fetchSpy = vi.fn();
    const beacon = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    vi.stubGlobal('navigator', { sendBeacon: beacon });
    const data = new Map<string, string>();
    const storage = {
      getItem: (k: string) => data.get(k) ?? null,
      setItem: (k: string, v: string) => void data.set(k, v),
      removeItem: (k: string) => void data.delete(k),
    };
    const store = createAppStore(storage);
    const p = createProfile({ nickname: '콩', grade: 3, now: new Date(), id: 'a' });
    if (!p) throw new Error('profile');
    store.saveProfile(p);
    store.changeAgeBand('adult', true);
    parseProfile(serializeProfile(p));
    parseAgeBand('x');
    canChangeAgeBand('elem-1', 'adult', true);
    levelFromStars(100);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it('the Worker source does not know the key (so a request body with it cannot be accepted by accident)', () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f) => {
        const full = join(dir, f);
        return statSync(full).isDirectory() ? walk(full) : /\.ts$/.test(f) ? [full] : [];
      });
    const root = join(process.cwd(), 'worker', 'src');
    const hits = walk(root).filter((f) => /ageBand|age_band/i.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});

import { webcrypto } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { createPinRecord, type ParentData, type PinCrypto } from '../lib/parentPin';
import { createAppStore } from './index';
import { PARENT_KEY, backupKey, parseParent, serializeParent } from './schema';

const crypto: PinCrypto = {
  subtle: webcrypto.subtle as unknown as SubtleCrypto,
  randomBytes: (n) => webcrypto.getRandomValues(new Uint8Array(n)),
};
const json = (v: unknown) => JSON.stringify(v);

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

describe('parent record (hanpan:v1:parent)', () => {
  it('acceptance 3: the stored value holds salt, hash, iterations, day and no digits; every device has its own salt', async () => {
    const a = await createPinRecord('4821', '2026-12-02', crypto);
    const b = await createPinRecord('4821', '2026-12-02', crypto);
    const storage = fakeStorage();
    createAppStore(storage).saveParent({ pin: a });
    const raw = storage.data.get(PARENT_KEY) ?? '';
    expect(raw).not.toContain('4821');
    expect(Object.keys((JSON.parse(raw) as { pin: object }).pin).sort()).toEqual(['hash', 'iterations', 'salt', 'setOn']);
    expect(a.salt).not.toBe(b.salt);
    expect(a.hash).not.toBe(b.hash);
  });

  it('round-trips pin, resetAt and lock', async () => {
    const data: ParentData = {
      pin: await createPinRecord('1357', '2026-12-02', crypto),
      resetAt: 1_700_000_000_000,
      lock: { wrong: 3, lockedUntil: 1_700_000_030_000 },
    };
    expect(parseParent(serializeParent(data))).toEqual({ ok: true, value: data });
    expect(parseParent(serializeParent({}))).toEqual({ ok: true, value: {} });
    const counting: ParentData = { lock: { wrong: 2, lockedUntil: null } };
    expect(parseParent(serializeParent(counting))).toEqual({ ok: true, value: counting });
  });

  it('a damaged field drops only that field', async () => {
    const pin = await createPinRecord('1357', '2026-12-02', crypto);
    const parse = (extra: Record<string, unknown>) => parseParent(json({ v: 1, pin, resetAt: 5, lock: { wrong: 1, lockedUntil: null }, ...extra }));
    expect(parse({ pin: { ...pin, hash: 'abc' } })).toEqual({ ok: true, value: { resetAt: 5, lock: { wrong: 1, lockedUntil: null } } });
    expect(parse({ pin: '1357' })).toEqual({ ok: true, value: { resetAt: 5, lock: { wrong: 1, lockedUntil: null } } });
    for (const resetAt of [-1, 1.5, '5', null, {}]) {
      expect(parse({ resetAt })).toEqual({ ok: true, value: { pin, lock: { wrong: 1, lockedUntil: null } } });
    }
    for (const lock of [{ wrong: 4, lockedUntil: null }, { wrong: -1, lockedUntil: null }, { wrong: 1, lockedUntil: 'x' }, { wrong: 1 }, 'x', []]) {
      expect(parse({ lock })).toEqual({ ok: true, value: { pin, resetAt: 5 } });
    }
  });

  it('missing, corrupt and newer values give an empty record (no password: the parent makes one)', () => {
    expect(parseParent(null)).toEqual({ ok: false, reason: 'missing' });
    expect(parseParent('{')).toEqual({ ok: false, reason: 'corrupt' });
    expect(parseParent(json({ pin: 1 }))).toEqual({ ok: false, reason: 'corrupt' });
    expect(parseParent(json({ v: 2 }))).toEqual({ ok: false, reason: 'newer_version' });
  });

  it('the store serves {} for damaged data, keeps a copy of the corrupt value, and never writes over a newer one', () => {
    const corrupt = fakeStorage({ [PARENT_KEY]: '{oops' });
    expect(createAppStore(corrupt).loadParent()).toEqual({});
    expect(corrupt.data.get(backupKey(PARENT_KEY))).toBe('{oops');
    const newer = fakeStorage({ [PARENT_KEY]: json({ v: 2, x: 1 }) });
    const store = createAppStore(newer);
    expect(store.loadParent()).toEqual({});
    expect(store.saveParent({ resetAt: 1 })).toEqual({ ok: false, reason: 'read_only' });
    expect(newer.data.get(PARENT_KEY)).toBe(json({ v: 2, x: 1 }));
  });

  it('no storage: works from memory', () => {
    const store = createAppStore(null);
    expect(store.saveParent({ resetAt: 7 })).toEqual({ ok: false, reason: 'unavailable' });
    expect(store.loadParent()).toEqual({ resetAt: 7 });
  });
});

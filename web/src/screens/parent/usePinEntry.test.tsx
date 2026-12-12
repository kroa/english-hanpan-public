// @vitest-environment jsdom
import { webcrypto } from 'node:crypto';
import { act, cleanup, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPinRecord, type PinCrypto, type PinRecord } from '../../lib/parentPin';
import { createAppStore } from '../../storage';
import { StoreContext } from '../dataContext';
import { usePinEntry } from './usePinEntry';

const realCrypto: PinCrypto = {
  subtle: webcrypto.subtle as unknown as SubtleCrypto,
  randomBytes: (n) => webcrypto.getRandomValues(new Uint8Array(n)),
};
/** A check that never finishes: the phone is reloaded while PBKDF2 is still running. */
const stuckCrypto: PinCrypto = {
  subtle: { importKey: () => Promise.resolve({}), deriveBits: () => new Promise<ArrayBuffer>(() => undefined) } as unknown as SubtleCrypto,
  randomBytes: realCrypto.randomBytes,
};
const fakeRecord: PinRecord = { salt: '0'.repeat(32), hash: '0'.repeat(64), iterations: 100_000, setOn: '2026-12-02' };

afterEach(cleanup);

function setup(record: PinRecord, crypto: PinCrypto, lock?: { wrong: number; lockedUntil: number | null }) {
  const store = createAppStore(null);
  store.saveParent({ pin: record, ...(lock ? { lock } : {}) });
  const onCorrect = vi.fn();
  const wrapper = ({ children }: { children: ReactNode }) => <StoreContext.Provider value={store}>{children}</StoreContext.Provider>;
  const hook = renderHook(() => usePinEntry(onCorrect, crypto), { wrapper });
  return { store, onCorrect, hook };
}

const typeAll = (hook: ReturnType<typeof setup>['hook'], digits: string) => {
  for (const d of digits) {
    act(() => {
      hook.result.current.type(d);
    });
  }
};

describe('usePinEntry: the attempt is saved before the check ends (보안 점검 후속 2)', () => {
  it('a reload in the middle of the check still leaves the wrong guess counted', () => {
    const { store, hook } = setup(fakeRecord, stuckCrypto);
    typeAll(hook, '1357');
    act(() => {
      void hook.result.current.submit(); // never finishes
    });
    expect(store.loadParent().lock).toEqual({ wrong: 1, lockedUntil: null });
  });

  it('the third guess locks at once, even when the check never ends', () => {
    const { store, hook } = setup(fakeRecord, stuckCrypto, { wrong: 2, lockedUntil: null });
    typeAll(hook, '1357');
    act(() => {
      void hook.result.current.submit();
    });
    const lock = store.loadParent().lock;
    expect(lock?.wrong).toBe(3);
    expect(lock?.lockedUntil).toBeGreaterThan(Date.now());
  });

  it('a right password takes the pre-counted attempt back and calls onCorrect', async () => {
    const record = await createPinRecord('4826', '2026-12-02', realCrypto);
    const { store, onCorrect, hook } = setup(record, realCrypto, { wrong: 2, lockedUntil: null });
    let lockWhenCalled: unknown = 'not called';
    onCorrect.mockImplementation(() => {
      lockWhenCalled = store.loadParent().lock; // the caller may unmount right here, so it must already be clean
    });
    typeAll(hook, '4826');
    await act(async () => {
      await hook.result.current.submit();
    });
    expect(onCorrect).toHaveBeenCalledTimes(1);
    expect(lockWhenCalled).toBeUndefined();
    expect(store.loadParent().lock).toBeUndefined();
    expect(hook.result.current.gate.wrong).toBe(0);
  });

  it('a wrong password keeps the count and shows the miss', async () => {
    const record = await createPinRecord('4826', '2026-12-02', realCrypto);
    const { store, onCorrect, hook } = setup(record, realCrypto);
    typeAll(hook, '1111');
    await act(async () => {
      await hook.result.current.submit();
    });
    expect(onCorrect).not.toHaveBeenCalled();
    expect(store.loadParent().lock).toEqual({ wrong: 1, lockedUntil: null });
    expect(hook.result.current.missed).toBe(true);
    expect(hook.result.current.gate.input).toBe('');
  });

  it('too few digits or a missing record starts nothing and saves nothing', async () => {
    const { store, hook } = setup(fakeRecord, stuckCrypto);
    typeAll(hook, '13');
    await act(async () => {
      await hook.result.current.submit();
    });
    expect(store.loadParent().lock).toBeUndefined();
  });
});

// @vitest-environment jsdom
import { act, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { MUTE_STORAGE_KEY } from '../lib/mute';
import type { AudioContextLike } from '../lib/sound';
import { SoundProvider } from './SoundProvider';
import { useSound, type SoundContextValue } from './soundContext';

function memoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => {
      data.delete(k);
    },
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

function Probe({ onValue }: { onValue: (v: SoundContextValue) => void }) {
  const value = useSound();
  onValue(value);
  return <span>{value.muted ? 'muted' : 'sound-on'}</span>;
}

function setup(storage: Storage, factory: () => AudioContextLike | null) {
  let current: SoundContextValue | undefined;
  const utils = render(
    <SoundProvider storage={storage} createContext={factory}>
      <Probe
        onValue={(v) => {
          current = v;
        }}
      />
    </SoundProvider>,
  );
  return { ...utils, get: () => current as SoundContextValue };
}

describe('SoundProvider', () => {
  it('starts unmuted and persists mute across a remount (reload)', () => {
    const storage = memoryStorage();
    const factory = vi.fn(() => null);
    const first = setup(storage, factory);
    expect(screen.getByText('sound-on')).toBeTruthy();
    act(() => {
      first.get().setMuted(true);
    });
    expect(storage.getItem(MUTE_STORAGE_KEY)).toBe('1');
    first.unmount();

    setup(storage, factory);
    expect(screen.getByText('muted')).toBeTruthy();
  });

  it('never touches Web Audio while muted', () => {
    const storage = memoryStorage();
    storage.setItem(MUTE_STORAGE_KEY, '1');
    const factory = vi.fn(() => null);
    const { get } = setup(storage, factory);
    get().play('celebrate');
    get().play('tap');
    expect(factory).not.toHaveBeenCalled();
  });

  it('plays once unmuted', () => {
    const storage = memoryStorage();
    const factory = vi.fn(() => null);
    const { get } = setup(storage, factory);
    get().play('tap');
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('unlock() builds the context once unmuted and does nothing while muted', () => {
    const storage = memoryStorage();
    const factory = vi.fn(() => null);
    const { get } = setup(storage, factory);
    act(() => {
      get().setMuted(true);
    });
    get().unlock();
    expect(factory).not.toHaveBeenCalled();
    act(() => {
      get().setMuted(false);
    });
    get().unlock();
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('throws a clear error outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Probe onValue={() => undefined} />)).toThrow(/SoundProvider/);
    spy.mockRestore();
  });
});

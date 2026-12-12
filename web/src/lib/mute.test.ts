import { describe, expect, it } from 'vitest';
import { MUTE_STORAGE_KEY, readMuted, writeMuted } from './mute';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => {
      data.set(k, v);
    },
    data,
  };
}

const throwing = {
  getItem: (): string | null => {
    throw new Error('blocked');
  },
  setItem: (): void => {
    throw new Error('blocked');
  },
};

describe('readMuted', () => {
  it('defaults to sound on', () => {
    expect(readMuted(memoryStorage())).toBe(false);
    expect(readMuted(null)).toBe(false);
    expect(readMuted(undefined)).toBe(false);
  });

  it('reads only the exact "1" as muted', () => {
    expect(readMuted(memoryStorage({ [MUTE_STORAGE_KEY]: '1' }))).toBe(true);
    expect(readMuted(memoryStorage({ [MUTE_STORAGE_KEY]: '0' }))).toBe(false);
    expect(readMuted(memoryStorage({ [MUTE_STORAGE_KEY]: 'true' }))).toBe(false);
    expect(readMuted(memoryStorage({ [MUTE_STORAGE_KEY]: '' }))).toBe(false);
  });

  it('survives storage that throws', () => {
    expect(readMuted(throwing)).toBe(false);
  });
});

describe('writeMuted', () => {
  it('round-trips both states', () => {
    const s = memoryStorage();
    expect(writeMuted(s, true)).toBe(true);
    expect(readMuted(s)).toBe(true);
    expect(writeMuted(s, false)).toBe(true);
    expect(readMuted(s)).toBe(false);
  });

  it('reports failure instead of throwing', () => {
    expect(writeMuted(throwing, true)).toBe(false);
    expect(writeMuted(null, true)).toBe(false);
  });
});

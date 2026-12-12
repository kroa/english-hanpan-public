// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WIDE_LANDSCAPE, useMediaQuery } from './useMediaQuery';

type Listener = () => void;

function fakeMatchMedia(initial: boolean) {
  let matches = initial;
  const listeners = new Set<Listener>();
  const list = {
    get matches() {
      return matches;
    },
    addEventListener: (_: string, l: Listener) => listeners.add(l),
    removeEventListener: (_: string, l: Listener) => listeners.delete(l),
  };
  const matchMedia = vi.fn(() => list);
  vi.stubGlobal('matchMedia', matchMedia);
  return {
    matchMedia,
    listeners,
    set(next: boolean) {
      matches = next;
      for (const l of listeners) l();
    },
  };
}

describe('useMediaQuery', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reads the current match for the given query', () => {
    const mm = fakeMatchMedia(true);
    const { result } = renderHook(() => useMediaQuery(WIDE_LANDSCAPE));
    expect(result.current).toBe(true);
    expect(mm.matchMedia).toHaveBeenCalledWith('(orientation: landscape) and (min-width: 900px)');
  });

  it('follows changes (rotation) and unsubscribes on unmount', () => {
    const mm = fakeMatchMedia(false);
    const { result, unmount } = renderHook(() => useMediaQuery(WIDE_LANDSCAPE));
    expect(result.current).toBe(false);
    act(() => {
      mm.set(true);
    });
    expect(result.current).toBe(true);
    act(() => {
      mm.set(false);
    });
    expect(result.current).toBe(false);
    unmount();
    expect(mm.listeners.size).toBe(0);
  });

  it('is false where matchMedia does not exist', () => {
    vi.stubGlobal('matchMedia', undefined);
    const { result } = renderHook(() => useMediaQuery(WIDE_LANDSCAPE));
    expect(result.current).toBe(false);
  });
});

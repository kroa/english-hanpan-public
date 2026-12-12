// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { navigate, useRoute } from './useRoute';

afterEach(() => {
  window.history.replaceState(null, '', '/');
});

describe('useRoute', () => {
  it('parses the current URL and follows navigate()', () => {
    window.history.replaceState(null, '', '/home');
    const { result } = renderHook(() => useRoute());
    expect(result.current.route).toEqual({ name: 'home' });
    act(() => {
      result.current.navigate({ name: 'play', game: 'listen', packId: 'g1-animals' });
    });
    expect(window.location.pathname).toBe('/play/listen/g1-animals');
    expect(result.current.route).toEqual({ name: 'play', game: 'listen', packId: 'g1-animals' });
  });

  it('follows the back button (popstate)', () => {
    window.history.replaceState(null, '', '/');
    const { result } = renderHook(() => useRoute());
    act(() => {
      window.history.pushState(null, '', '/home');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    expect(result.current.route).toEqual({ name: 'home' });
  });

  it('push adds a history entry, replace does not, and the same path is a no-op', () => {
    window.history.replaceState(null, '', '/');
    const push = vi.spyOn(window.history, 'pushState');
    const replace = vi.spyOn(window.history, 'replaceState');
    navigate({ name: 'home' });
    expect(push).toHaveBeenCalledTimes(1);
    navigate({ name: 'home' });
    navigate({ name: 'home' }, { replace: true });
    expect(push).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();
    navigate({ name: 'start' }, { replace: true });
    expect(replace).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/');
  });
});

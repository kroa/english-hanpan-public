// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAutoClose } from './useAutoClose';

describe('useAutoClose', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('fires exactly at the deadline, not before', () => {
    const onClose = vi.fn();
    renderHook(() => {
      useAutoClose(true, 1600, onClose);
    });
    vi.advanceTimersByTime(1599);
    expect(onClose).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('does nothing while closed', () => {
    const onClose = vi.fn();
    renderHook(() => {
      useAutoClose(false, 1600, onClose);
    });
    vi.advanceTimersByTime(5000);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('cancels when closed early (tap to skip) and restarts on reopen', () => {
    const onClose = vi.fn();
    const { rerender } = renderHook(({ open }) => {
      useAutoClose(open, 1600, onClose);
    }, { initialProps: { open: true } });
    vi.advanceTimersByTime(800);
    rerender({ open: false });
    vi.advanceTimersByTime(2000);
    expect(onClose).not.toHaveBeenCalled();
    rerender({ open: true });
    vi.advanceTimersByTime(1600);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('cancels on unmount', () => {
    const onClose = vi.fn();
    const { unmount } = renderHook(() => {
      useAutoClose(true, 1600, onClose);
    });
    unmount();
    vi.advanceTimersByTime(2000);
    expect(onClose).not.toHaveBeenCalled();
  });
});

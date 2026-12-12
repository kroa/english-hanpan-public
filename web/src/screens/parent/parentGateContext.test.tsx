// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GATE_OPEN_MS } from '../../lib/parentGate';
import { ParentGateProvider } from './parentGateContext';
import { useParentGate } from './parentGateState';

function Probe() {
  const { open, passedAt, pass, clear } = useParentGate();
  return (
    <div>
      <p data-testid="state">{open ? 'open' : 'closed'}</p>
      <p data-testid="at">{String(passedAt)}</p>
      <button type="button" onClick={() => { pass(Date.now()); }}>
        pass
      </button>
      <button type="button" onClick={clear}>
        clear
      </button>
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  localStorage.clear();
});

describe('ParentGateProvider', () => {
  it('is closed first, opens on pass, and closes by itself exactly after 10 minutes', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    render(
      <ParentGateProvider>
        <Probe />
      </ParentGateProvider>,
    );
    expect(screen.getByTestId('state').textContent).toBe('closed');
    act(() => {
      screen.getByText('pass').click();
    });
    expect(screen.getByTestId('state').textContent).toBe('open');
    act(() => {
      vi.advanceTimersByTime(GATE_OPEN_MS - 1);
    });
    expect(screen.getByTestId('state').textContent).toBe('open');
    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByTestId('state').textContent).toBe('closed');
  });

  it('clear closes at once; the pass is never written to storage', () => {
    vi.useFakeTimers({ now: 1_000_000 });
    render(
      <ParentGateProvider>
        <Probe />
      </ParentGateProvider>,
    );
    act(() => {
      screen.getByText('pass').click();
    });
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    act(() => {
      screen.getByText('clear').click();
    });
    expect(screen.getByTestId('state').textContent).toBe('closed');
    expect(screen.getByTestId('at').textContent).toBe('null');
  });

  it('a new mount starts closed again (leaving the screen drops the pass)', () => {
    const first = render(
      <ParentGateProvider>
        <Probe />
      </ParentGateProvider>,
    );
    act(() => {
      screen.getByText('pass').click();
    });
    first.unmount();
    render(
      <ParentGateProvider>
        <Probe />
      </ParentGateProvider>,
    );
    expect(screen.getByTestId('state').textContent).toBe('closed');
  });
});

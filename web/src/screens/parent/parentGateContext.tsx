/** "부모님 확인" state of the parent corner (ADR 0015 4절): memory only, never stored, gone when the screen goes away. */
import { useCallback, useEffect, useMemo, useReducer, useState, type ReactNode } from 'react';
import { gateMsLeft, isGateOpen } from '../../lib/parentGate';
import { ParentGateContext } from './parentGateState';

/** Lives inside the parent screen, so leaving /parent (unmount) or reloading drops the pass. `nowFn` is injected for tests. */
export function ParentGateProvider({ children, nowFn = Date.now }: { children: ReactNode; nowFn?: () => number }) {
  const [passedAt, setPassedAt] = useState<number | null>(null);
  const [resetCancelled, setResetCancelled] = useState(false);
  const [, recheck] = useReducer((n: number) => n + 1, 0);
  const open = isGateOpen(passedAt, nowFn());

  // Close the content at the moment the 10 minutes end, and look again when the tab comes back to the front.
  useEffect(() => {
    if (passedAt === null) return;
    const left = gateMsLeft(passedAt, nowFn());
    const timer = left > 0 ? window.setTimeout(recheck, left) : undefined;
    const onShow = () => {
      if (document.visibilityState === 'visible') recheck();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      document.removeEventListener('visibilitychange', onShow);
    };
  }, [passedAt, nowFn]);

  const pass = useCallback((now: number, cancelled = false) => {
    setResetCancelled(cancelled);
    setPassedAt(now);
  }, []);
  const clear = useCallback(() => {
    setPassedAt(null);
    setResetCancelled(false);
  }, []);
  const value = useMemo(() => ({ passedAt, open, resetCancelled, pass, clear }), [passedAt, open, resetCancelled, pass, clear]);
  return <ParentGateContext.Provider value={value}>{children}</ParentGateContext.Provider>;
}

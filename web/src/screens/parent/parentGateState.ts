import { createContext, useContext } from 'react';

export interface ParentGateValue {
  /** Epoch ms of the pass; null before the gate was passed. */
  readonly passedAt: number | null;
  /** False after 10 minutes (the provider re-renders at that moment). */
  readonly open: boolean;
  /** True when this pass also cancelled a waiting password reset. */
  readonly resetCancelled: boolean;
  readonly pass: (now: number, resetCancelled?: boolean) => void;
  readonly clear: () => void;
}

export const ParentGateContext = createContext<ParentGateValue | null>(null);

export function useParentGate(): ParentGateValue {
  const value = useContext(ParentGateContext);
  if (!value) throw new Error('useParentGate must be used inside ParentGateProvider');
  return value;
}

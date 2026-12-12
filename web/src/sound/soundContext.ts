import { createContext, useContext } from 'react';
import type { SoundKind } from '../lib/sound';

export interface SoundContextValue {
  readonly muted: boolean;
  readonly setMuted: (muted: boolean) => void;
  readonly play: (kind: SoundKind) => void;
  /** Wakes Web Audio inside a tap (first tap of a round), so later effect sounds are allowed. */
  readonly unlock: () => void;
}

export const SoundContext = createContext<SoundContextValue | null>(null);

export function useSound(): SoundContextValue {
  const value = useContext(SoundContext);
  if (!value) {
    throw new Error('useSound must be used inside <SoundProvider>');
  }
  return value;
}

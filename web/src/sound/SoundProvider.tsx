import { useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import { browserStorage, readMuted, writeMuted } from '../lib/mute';
import {
  createBrowserAudioContext,
  createSoundPlayer,
  type AudioContextLike,
  type SoundKind,
} from '../lib/sound';
import { SoundContext, type SoundContextValue } from './soundContext';

interface Props {
  children: ReactNode;
  /** Injectable for tests. */
  createContext?: () => AudioContextLike | null;
  storage?: Storage | null;
}

export function SoundProvider({ children, createContext, storage }: Props) {
  const store = storage === undefined ? browserStorage() : storage;
  const [muted, setMutedState] = useState(() => readMuted(store));
  const mutedRef = useRef(muted);
  const [player] = useState(() => createSoundPlayer(createContext ?? createBrowserAudioContext));

  const setMuted = useCallback(
    (next: boolean) => {
      mutedRef.current = next;
      setMutedState(next);
      writeMuted(store, next);
    },
    [store],
  );

  const play = useCallback(
    (kind: SoundKind) => {
      player.play(kind, mutedRef.current);
    },
    [player],
  );

  const unlock = useCallback(() => {
    player.unlock(mutedRef.current);
  }, [player]);

  const value = useMemo<SoundContextValue>(
    () => ({ muted, setMuted, play, unlock }),
    [muted, setMuted, play, unlock],
  );

  return <SoundContext.Provider value={value}>{children}</SoundContext.Provider>;
}

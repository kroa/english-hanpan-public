import { useState, type ReactNode } from 'react';
import type { SoundKind } from '../lib/sound';
import { SoundContext } from '../sound/soundContext';

const noop = () => undefined;

/** Test-only sound provider: real mute state, injected play() and unlock() spies. */
export function FakeSound({
  play,
  unlock = noop,
  initialMuted,
  children,
}: {
  play: (k: SoundKind) => void;
  unlock?: () => void;
  initialMuted: boolean;
  children: ReactNode;
}) {
  const [muted, setMuted] = useState(initialMuted);
  return <SoundContext.Provider value={{ muted, setMuted, play, unlock }}>{children}</SoundContext.Provider>;
}

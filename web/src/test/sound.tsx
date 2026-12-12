import { render, type RenderResult } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi, type Mock } from 'vitest';
import type { SoundKind } from '../lib/sound';
import { FakeSound } from './FakeSound';

/** Renders ui inside a fake sound context and returns the play() and unlock() spies. */
export function renderWithSound(
  ui: ReactElement,
  { muted = false }: { muted?: boolean } = {},
): RenderResult & { play: Mock<(k: SoundKind) => void>; unlock: Mock<() => void> } {
  const play = vi.fn<(k: SoundKind) => void>();
  const unlock = vi.fn<() => void>();
  const result = render(
    <FakeSound play={play} unlock={unlock} initialMuted={muted}>
      {ui}
    </FakeSound>,
  );
  return { ...result, play, unlock };
}

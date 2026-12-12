// @vitest-environment jsdom
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MUTE_STORAGE_KEY } from '../lib/mute';
import type { SpeakResult, Speaker } from '../lib/speech';
import { SoundProvider } from './SoundProvider';
import { SpeechProvider } from './SpeechProvider';
import { useSound } from './soundContext';
import { useSpeech, type SpeechContextValue } from './speechContext';

function fakeSpeaker(result: SpeakResult = 'spoken', supported = true) {
  const speak = vi.fn<Speaker['speak']>(() => Promise.resolve(result));
  const cancel = vi.fn();
  const speaker: Speaker = { supported, speak, cancel, warmUp: vi.fn() };
  return { speaker, speak, cancel };
}

function mutedStorage(): Storage {
  const data = new Map<string, string>([[MUTE_STORAGE_KEY, '1']]);
  return {
    get length() {
      return data.size;
    },
    clear: () => {
      data.clear();
    },
    getItem: (k) => data.get(k) ?? null,
    key: (i) => [...data.keys()][i] ?? null,
    removeItem: (k) => {
      data.delete(k);
    },
    setItem: (k, v) => {
      data.set(k, v);
    },
  };
}

function setup(speaker: Speaker) {
  let current: SpeechContextValue | undefined;
  function Probe() {
    const value = useSpeech();
    const { muted } = useSound();
    current = value;
    return (
      <span>
        {value.readingMode ? 'reading' : 'listening'} {muted ? 'muted' : 'sound-on'}
      </span>
    );
  }
  const utils = render(
    <SoundProvider storage={mutedStorage()} createContext={() => null}>
      <SpeechProvider speaker={speaker}>
        <Probe />
      </SpeechProvider>
    </SoundProvider>,
  );
  return { ...utils, get: () => current as SpeechContextValue };
}

afterEach(cleanup);

describe('SpeechProvider', () => {
  it('speaks even while effect sounds are muted (정책 결정 3번)', async () => {
    const { speaker, speak } = fakeSpeaker();
    const { get } = setup(speaker);
    expect(screen.getByText('listening muted')).toBeTruthy();
    await act(async () => {
      await expect(get().speak('dog', 'slow')).resolves.toBe('spoken');
    });
    expect(speak).toHaveBeenCalledWith('dog', 'slow');
    expect(screen.getByText('listening muted')).toBeTruthy();
  });

  it('starts in reading mode when speech is unsupported', () => {
    const { speaker } = fakeSpeaker('unsupported', false);
    const { get } = setup(speaker);
    expect(get().supported).toBe(false);
    expect(screen.getByText(/reading/)).toBeTruthy();
  });

  it.each<SpeakResult>(['no_voice', 'error'])('switches to reading mode after %s and can be reset', async (result) => {
    const { speaker } = fakeSpeaker(result);
    const { get } = setup(speaker);
    await act(async () => {
      await get().speak('dog');
    });
    expect(screen.getByText(/reading/)).toBeTruthy();
    act(() => {
      get().resetReadingMode();
    });
    expect(screen.getByText(/listening/)).toBeTruthy();
  });

  it.each<SpeakResult>(['timeout', 'interrupted'])('stays in listening mode after %s', async (result) => {
    const { speaker } = fakeSpeaker(result);
    const { get } = setup(speaker);
    await act(async () => {
      await get().speak('dog');
    });
    expect(screen.getByText(/listening/)).toBeTruthy();
  });

  it('cancels speech on cancel() and on unmount', () => {
    const { speaker, cancel } = fakeSpeaker();
    const { get, unmount } = setup(speaker);
    get().cancel();
    expect(cancel).toHaveBeenCalledTimes(1);
    unmount();
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('throws a clear error outside the provider', () => {
    function Bare() {
      useSpeech();
      return null;
    }
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Bare />)).toThrow(/SpeechProvider/);
    spy.mockRestore();
  });
});

describe('SpeechProvider warm-up', () => {
  it('wakes the speaker on the first user gesture only', () => {
    const warmUp = vi.fn();
    const speaker: Speaker = { supported: true, speak: vi.fn(() => Promise.resolve('spoken' as const)), cancel: vi.fn(), warmUp };
    render(
      <SpeechProvider speaker={speaker}>
        <div />
      </SpeechProvider>,
    );
    expect(warmUp).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pointerup'));
    window.dispatchEvent(new Event('pointerup'));
    expect(warmUp).toHaveBeenCalledTimes(1);
  });
});

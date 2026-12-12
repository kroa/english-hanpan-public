import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  createBrowserSpeaker,
  detectBrowserEnv,
  needsReadingMode,
  type BrowserEnv,
  type Speaker,
  type SpeechRate,
} from '../lib/speech';
import { SpeechContext, type SpeechContextValue } from './speechContext';

interface Props {
  children: ReactNode;
  /** Injectable for tests. */
  speaker?: Speaker;
  browserEnv?: BrowserEnv;
}

/** Word pronunciation (listen-game.md 4절). Separate from SoundProvider: mute never silences words. */
export function SpeechProvider({ children, speaker: injected, browserEnv }: Props) {
  const [speaker] = useState(() => injected ?? createBrowserSpeaker());
  const [env] = useState(() => browserEnv ?? detectBrowserEnv());
  const [failed, setFailed] = useState(false);

  // First user gesture: wake the TTS engine silently so the first real word is not 1~3s late (Android).
  useEffect(() => {
    const wake = () => {
      speaker.warmUp();
      window.removeEventListener('pointerup', wake, true);
      window.removeEventListener('keydown', wake, true);
    };
    window.addEventListener('pointerup', wake, true);
    window.addEventListener('keydown', wake, true);
    return () => {
      window.removeEventListener('pointerup', wake, true);
      window.removeEventListener('keydown', wake, true);
    };
  }, [speaker]);

  useEffect(
    () => () => {
      speaker.cancel();
    },
    [speaker],
  );

  const speak = useCallback(
    async (text: string, rate?: SpeechRate) => {
      const result = await speaker.speak(text, rate);
      if (needsReadingMode(result)) setFailed(true);
      return result;
    },
    [speaker],
  );
  const cancel = useCallback(() => {
    speaker.cancel();
  }, [speaker]);
  const resetReadingMode = useCallback(() => {
    setFailed(false);
  }, []);

  const value = useMemo<SpeechContextValue>(
    () => ({
      supported: speaker.supported,
      readingMode: !speaker.supported || failed,
      speak,
      cancel,
      resetReadingMode,
      env,
    }),
    [speaker, failed, speak, cancel, resetReadingMode, env],
  );

  return <SpeechContext.Provider value={value}>{children}</SpeechContext.Provider>;
}

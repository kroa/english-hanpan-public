import { createContext, useContext } from 'react';
import type { BrowserEnv, SpeakResult, SpeechRate } from '../lib/speech';

export interface SpeechContextValue {
  /** speechSynthesis exists on this device. */
  readonly supported: boolean;
  /**
   * Show the word as text (읽기 모드): speech is missing, or a word failed to play (unsupported, no voice,
   * error). Stays on until resetReadingMode (e.g. a new round).
   */
  readonly readingMode: boolean;
  /** Speaks a word. Not affected by the mute button (정책 결정 3번). */
  readonly speak: (text: string, rate?: SpeechRate) => Promise<SpeakResult>;
  readonly cancel: () => void;
  readonly resetReadingMode: () => void;
  /** Phone vs PC and Brave, for the reading-mode notice wording. */
  readonly env: BrowserEnv;
}

export const SpeechContext = createContext<SpeechContextValue | null>(null);

export function useSpeech(): SpeechContextValue {
  const value = useContext(SpeechContext);
  if (!value) {
    throw new Error('useSpeech must be used inside <SpeechProvider>');
  }
  return value;
}

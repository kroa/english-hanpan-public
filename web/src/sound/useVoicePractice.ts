import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import {
  browserRecorderDeps,
  createVoiceRecorder,
  type RecorderDeps,
  type RecorderFailure,
  type RecorderState,
} from '../lib/recorder';
import { VOICE_PRACTICE_ENABLED } from '../lib/voicePracticeConfig';
import { useSpeech } from './speechContext';

export interface VoicePractice {
  /** False = no record button at all (unsupported browser or the feature switch is off). */
  readonly available: boolean;
  readonly state: RecorderState;
  readonly failure: RecorderFailure | null;
  /** Stops Mongle first (one sound at a time, ADR 0011 6절), then asks for the microphone. */
  readonly start: () => void;
  readonly stop: () => void;
  /** Stops Mongle first, then plays my voice. */
  readonly playMine: () => void;
  readonly pauseMine: () => void;
  /** Back from the settings: opens the microphone path again unless the permission is still denied. */
  readonly recover: () => void;
  readonly dispose: () => void;
}

const UNSUPPORTED: RecorderDeps = {
  supported: false,
  getUserMedia: () => Promise.reject(new Error('unsupported')),
  createRecorder: () => {
    throw new Error('unsupported');
  },
  createObjectURL: () => '',
  revokeObjectURL: () => undefined,
  createAudio: () => {
    throw new Error('unsupported');
  },
  setTimeout: () => null,
  clearTimeout: () => undefined,
  now: () => 0,
};

/**
 * One recorder per screen (ADR 0011 8절). Disposed on unmount, when the page is hidden and on pagehide.
 * `deps`: undefined = the real browser, null = unsupported (tests inject fakes).
 */
export function useVoicePractice(deps?: RecorderDeps | null): VoicePractice {
  const speech = useSpeech();
  const [recorder] = useState(() => {
    const real = deps === undefined ? browserRecorderDeps() : deps;
    return createVoiceRecorder(VOICE_PRACTICE_ENABLED && real ? real : UNSUPPORTED);
  });
  const snap = useSyncExternalStore(recorder.subscribe, recorder.snapshot, recorder.snapshot);
  const [available] = useState(() => snap.failure !== 'unsupported');

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') recorder.dispose();
      else void recorder.recover();
    };
    const onPageHide = () => {
      recorder.dispose();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onPageHide);
      recorder.dispose();
    };
  }, [recorder]);

  const { cancel } = speech;
  const start = useCallback(() => {
    cancel();
    void recorder.start();
  }, [cancel, recorder]);
  const recover = useCallback(() => {
    void recorder.recover();
  }, [recorder]);
  const playMine = useCallback(() => {
    cancel();
    recorder.playMine();
  }, [cancel, recorder]);

  return useMemo(
    () => ({
      available,
      state: snap.state,
      failure: snap.failure,
      start,
      stop: recorder.stop,
      playMine,
      pauseMine: recorder.pauseMine,
      recover,
      dispose: recorder.dispose,
    }),
    [available, snap, start, playMine, recover, recorder],
  );
}

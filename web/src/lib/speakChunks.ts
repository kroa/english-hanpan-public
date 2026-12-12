/**
 * "끊어 듣기" (ADR 0017 14-1): the words of a sentence spoken one by one with a short gap. A helper on top of the existing
 * Speaker; the Speaker interface (`speak`, `cancel`) does not change. Pure apart from the injected timer functions.
 */
import { needsReadingMode, type SpeakResult, type Speaker, type SpeechRate } from './speech';

/** Default pause between two words. */
export const CHUNK_GAP_MS = 350;

export interface ChunkDeps {
  readonly gapMs: number;
  readonly setTimeout: (cb: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  /** Called right before each word is spoken, with its index (the dotted box lights up, ADR 0018 6절). Never after a stop. */
  readonly onWordStart?: (index: number) => void;
}

export interface ChunkRun {
  /** Stops the run: the pending pause is cleared and the Speaker is cancelled. `done` then resolves 'interrupted'. */
  cancel(): void;
  /**
   * 'spoken' when the words were played (a 'timeout' word does not stop the run: it may have been heard), 'interrupted' when
   * another play or `cancel` cut in, or the first result for which `needsReadingMode` is true (the run stops there).
   * A run where every word timed out resolves 'timeout'. Never rejects.
   */
  readonly done: Promise<SpeakResult>;
}

export function speakWordsInOrder(speaker: Speaker, words: readonly string[], rate: SpeechRate, deps: ChunkDeps): ChunkRun {
  // Read through a function: the flag changes inside cancel() while run() awaits.
  const flag = { cancelled: false };
  const stopped = () => flag.cancelled;
  let timer: unknown = null;
  let wake: (() => void) | null = null;

  const pause = () =>
    new Promise<void>((resolve) => {
      wake = resolve;
      timer = deps.setTimeout(() => {
        timer = null;
        wake = null;
        resolve();
      }, deps.gapMs);
    });

  const run = async (): Promise<SpeakResult> => {
    let anySpoken = false;
    for (let i = 0; i < words.length; i += 1) {
      if (stopped()) return 'interrupted';
      if (i > 0) {
        await pause();
        if (stopped()) return 'interrupted';
      }
      const word = words[i] ?? '';
      deps.onWordStart?.(i);
      let result: SpeakResult;
      try {
        result = await speaker.speak(word, rate);
      } catch {
        result = 'error';
      }
      if (stopped() || result === 'interrupted') return 'interrupted';
      if (needsReadingMode(result)) return result;
      if (result === 'spoken') anySpoken = true;
    }
    return anySpoken || words.length === 0 ? 'spoken' : 'timeout';
  };

  const done = run();
  return {
    done,
    cancel() {
      if (flag.cancelled) return;
      flag.cancelled = true;
      if (timer !== null) deps.clearTimeout(timer);
      timer = null;
      const resume = wake;
      wake = null;
      resume?.();
      speaker.cancel();
    },
  };
}

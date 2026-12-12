/**
 * Word pronunciation through the browser's speechSynthesis (first-game-flow.md 4-4, listen-game.md 4절).
 * Pure core with injected dependencies, the same pattern as lib/sound.ts createSoundPlayer.
 *
 * - Mute does NOT apply here (정책 결정 3번): the mute button turns off effect sounds only. Hearing the word
 *   is the question itself, so the speaker buttons always speak.
 * - When speaking is impossible the screen switches to reading mode (word shown as text): see needsReadingMode.
 * - Only reviewed word data is spoken, never anything a child typed.
 */
import type { Grade, GradeBand } from './grade';

/** "보통", "천천히", and "더 천천히" (the 천천히 button for 1~2학년, whose normal play is already slow). */
export type SpeechRate = 'normal' | 'slow' | 'slower';
export const SPEECH_RATE_VALUES: Readonly<Record<SpeechRate, number>> = { normal: 1, slow: 0.8, slower: 0.6 };

/** Rate of the automatic first play per grade (first-game-flow.md 2절: 1~2학년 기본 "천천히"). */
export const DEFAULT_SPEECH_RATE: Readonly<Record<GradeBand, SpeechRate>> = { '1-2': 'slow', '3-4': 'normal', '5-6': 'normal' };

/**
 * Word pronunciation per grade (grade-levels.md 2절): 1학년 starts slow, 2~6학년 normal.
 * Conversation lines keep the band-wide DEFAULT_SPEECH_RATE above.
 */
export const WORD_SPEECH_RATE: Readonly<Record<Grade, SpeechRate>> = { 1: 'slow', 2: 'normal', 3: 'normal', 4: 'normal', 5: 'normal', 6: 'normal' };

/** The word "천천히" button: one step slower than the grade's normal play (1학년 -> slower). */
export const WORD_SLOW_BUTTON_RATE: Readonly<Record<Grade, SpeechRate>> = { 1: 'slower', 2: 'slow', 3: 'slow', 4: 'slow', 5: 'slow', 6: 'slow' };

/** The "천천히" button: one step slower than the grade's normal play (first-game-screens.md 2-10). */
export const SLOW_BUTTON_RATE: Readonly<Record<GradeBand, SpeechRate>> = { '1-2': 'slower', '3-4': 'slow', '5-6': 'slow' };

export const SPEECH_LANG = 'en-US';

/**
 * - spoken: the engine started and finished the word.
 * - timeout: started but no end arrived in time (some Android engines skip onend); may have spoken.
 * - interrupted: a newer word or cancel() replaced it.
 * - unsupported: no speechSynthesis at all.
 * - blocked: the browser gives no voice list and plays nothing (seen on Brave): another browser helps.
 * - no_voice: this device has no usable English voice (none in the list, or the English voice never starts):
 *   installing English in the phone's text-to-speech settings helps.
 * - error: the engine reported an error.
 */
export type SpeakResult = 'spoken' | 'unsupported' | 'blocked' | 'no_voice' | 'interrupted' | 'error' | 'timeout';

export interface VoiceLike {
  readonly lang: string;
  readonly name: string;
  readonly localService: boolean;
  readonly default: boolean;
}

export interface UtteranceLike {
  text: string;
  lang: string;
  rate: number;
  /** 0..1; the warm-up word is spoken at 0. Fakes may leave it out. */
  volume?: number;
  voice: VoiceLike | null;
  onstart: (() => void) | null;
  onend: (() => void) | null;
  onerror: ((event: { error?: string }) => void) | null;
}

/** The part of window.speechSynthesis we use. */
export interface SynthLike {
  getVoices(): readonly VoiceLike[];
  speak(utterance: UtteranceLike): void;
  cancel(): void;
  /** Real engines report these; fakes may leave them out (treated as idle). */
  readonly speaking?: boolean;
  readonly pending?: boolean;
  readonly paused?: boolean;
  resume?(): void;
  addEventListener?(type: 'voiceschanged', cb: () => void): void;
  removeEventListener?(type: 'voiceschanged', cb: () => void): void;
}

export interface SpeakerDeps {
  readonly synth: SynthLike | null;
  readonly createUtterance: (text: string) => UtteranceLike;
  readonly setTimeout: (cb: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  /** Milliseconds clock (performance.now in the browser), used to spot an end that came impossibly fast. */
  readonly now: () => number;
}

export interface Speaker {
  /** speechSynthesis exists (says nothing about voices). */
  readonly supported: boolean;
  /** Speaks one word. A newer call cancels the one still playing; that one resolves 'interrupted'. */
  speak(text: string, rate?: SpeechRate): Promise<SpeakResult>;
  cancel(): void;
  /**
   * Wakes the device's text-to-speech engine with an inaudible utterance (volume 0). Call it from the first user
   * gesture: a cold Android engine needs 1~3s to speak its first word. Runs once; later calls do nothing.
   */
  warmUp(): void;
}

/** How long to wait for a late voice list (Chrome fills it asynchronously). */
export const VOICES_WAIT_MS = 1000;
/** While waiting, the list is also polled this often: some Android Chrome builds fill it without voiceschanged. */
export const VOICES_POLL_MS = 100;

/**
 * Silent-engine check (bug: Galaxy Fold4, Brave and Chrome, no sound and no reading mode).
 * A word only counts as played when the engine proves it started:
 * - onstart must arrive within START_WAIT_MS of speak(), otherwise the word failed (queue cancelled);
 * - an onend without onstart, or sooner than MIN_SPOKEN_MS after speak(), is not real speech.
 * Failed this way: 'blocked' when the voice list was empty (browser), 'no_voice' when an English voice was
 * picked (device engine). Before, such a word ended as 'timeout', which never turned reading mode on.
 *
 * Why a healthy device is not pushed into reading mode:
 * - The Web Speech API spec defines the utterance "start" event as "fired when this utterance has begun to be
 *   spoken" (MDN: SpeechSynthesisUtterance start event, supported in Chrome Android and Safari iOS).
 *   Chromium Android forwards the platform TTS start callback (UtteranceProgressListener.onStart) to it, and
 *   WebKit iOS forwards AVSpeechSynthesizer didStartSpeechUtterance. Both fire before audio ends.
 * - 3s covers a slow (cold) Android TTS engine start; the shortest English word takes several hundred ms to say.
 * - After start, a missing onend still ends as 'timeout' (no reading mode), as before.
 */
export const START_WAIT_MS = 3000;
export const MIN_SPOKEN_MS = 150;

/**
 * Chrome Android drops an utterance spoken in the same task right after cancel() (widely reported; the usual
 * workaround is a short delay). So cancel() runs only when the engine is busy, and then speak waits this long.
 * When nothing is playing (always the first word of a round) speak stays synchronous inside the tap: iOS Safari
 * only starts speech from a user gesture, and Chrome needs (sticky) user activation or fires 'not-allowed'.
 */
export const CANCEL_GAP_MS = 120;

/** How long after our own word ended a still-true `speaking` is read as the engine's stale flag. */
export const STALE_SPEAKING_MS = 1500;

/** After start, some Android engines never fire onend: give up after this long. */
export function speechTimeoutMs(text: string): number {
  return Math.min(6000, 1500 + 150 * text.length);
}

/**
 * Splits a voice lang into language and region. Handles BCP 47 ("en-US"), Android/Samsung forms ("en_US",
 * "eng_USA", "eng-usa"), lower case, and extra subtags ("en-us-x-sfg-local").
 */
export function parseVoiceLang(lang: string): { language: string; region: string } {
  const [language = '', region = ''] = lang.trim().toLowerCase().replace(/_/g, '-').split('-');
  return { language, region };
}

const isEnglish = (v: VoiceLike) => {
  const { language } = parseVoiceLang(v.lang);
  return language === 'en' || language === 'eng';
};
const isUS = (v: VoiceLike) => {
  const { region } = parseVoiceLang(v.lang);
  return isEnglish(v) && (region === 'us' || region === 'usa');
};

/**
 * Every English voice in the order we try them; never a non-English voice.
 * On-device voices first (en-US, then other English), network voices last (en-US, then other English):
 * PC Chrome's remote "Google US English" was seen failing at once (12ms) on a Korean Windows PC, while
 * on-device voices (Microsoft Zira/David/Mark, Apple Samantha, Android/Samsung TTS) do not need the network.
 */
export function englishVoices(voices: readonly VoiceLike[]): VoiceLike[] {
  const en = voices.filter(isEnglish);
  const local = en.filter((v) => v.localService);
  const remote = en.filter((v) => !v.localService);
  const usFirst = (list: VoiceLike[]) => [...list.filter(isUS), ...list.filter((v) => !isUS(v))];
  return [...usFirst(local), ...usFirst(remote)];
}

/** The first voice englishVoices() would try, or null. */
export function pickEnglishVoice(voices: readonly VoiceLike[]): VoiceLike | null {
  return englishVoices(voices)[0] ?? null;
}

/** How many English voices one word may try: the first pick plus one fallback. */
export const MAX_VOICE_ATTEMPTS = 2;

/** Results after which the word must be shown as text for the rest of the round. timeout may have spoken. */
export function needsReadingMode(result: SpeakResult): boolean {
  return (
    result === 'unsupported' || result === 'blocked' || result === 'no_voice' || result === 'error'
  );
}

/** Where the page runs, for the wording of the reading-mode notice. */
export interface BrowserEnv {
  /** Brave (navigator.brave): its fingerprint protection can hide or silence voices on phones and PCs. */
  readonly brave: boolean;
  /** Phone or tablet (fixes: Chrome / 삼성 인터넷, phone TTS settings) vs PC (fix: Chrome / Edge). */
  readonly mobile: boolean;
}
export const DEFAULT_BROWSER_ENV: BrowserEnv = { brave: false, mobile: true };

/** Reads BrowserEnv from navigator / matchMedia (injectable for tests). Never throws. */
export function detectBrowserEnv(
  nav: { readonly userAgent?: string } | undefined = typeof navigator === 'undefined' ? undefined : navigator,
  coarsePointer: () => boolean = () =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(pointer: coarse)').matches
      : false,
): BrowserEnv {
  try {
    const ua = nav?.userAgent ?? '';
    return {
      brave: nav !== undefined && 'brave' in nav,
      // UA tokens for phones/tablets; a coarse primary pointer also covers iPadOS (desktop UA) and emulators.
      mobile: /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || coarsePointer(),
    };
  } catch {
    return DEFAULT_BROWSER_ENV;
  }
}

/**
 * What the reading-mode notice suggests:
 * - 'browserPc': on a PC, open in Chrome or Edge (they ship English voices; Brave desktop may hide or silence them);
 * - 'browser': on a phone, open in Chrome or 삼성 인터넷 (no speechSynthesis, an empty voice list, or Brave);
 * - 'device': on a phone, install English in the text-to-speech settings (no English voice that plays).
 */
export type SoundFix = 'browser' | 'browserPc' | 'device';
export function soundFixFor(result: SpeakResult, env: BrowserEnv = DEFAULT_BROWSER_ENV): SoundFix | null {
  if (!needsReadingMode(result)) return null;
  if (!env.mobile) return 'browserPc';
  if (env.brave) return 'browser';
  return result === 'unsupported' || result === 'blocked' ? 'browser' : 'device';
}

/** Engine errors that mean "no English voice here" (Web Speech API SpeechSynthesisErrorCode). */
const NO_VOICE_ERRORS = new Set(['language-unavailable', 'voice-unavailable', 'synthesis-unavailable']);

/** Optional debug trace (used by /check-sound): what the speaker tried and what the engine answered. */
export type SpeechTrace = (event: string, detail?: string) => void;

export const voiceLabel = (v: VoiceLike | null): string =>
  v ? `${v.name} / ${v.lang} / ${v.localService ? '기기 안' : '원격'}` : 'lang만 (기본 음성)';

export function createSpeaker(deps: SpeakerDeps, trace: SpeechTrace = () => undefined): Speaker {
  const { synth } = deps;
  /** Settles the utterance currently in flight (or waiting for voices / the cancel gap). */
  let settleCurrent: ((result: SpeakResult) => void) | null = null;
  /**
   * The utterance in flight. Chrome can garbage-collect an utterance nobody references and then never fire its
   * events (long-standing Chromium report, see MDN/StackOverflow workarounds): hold it until it settles.
   */
  const live: { utterance: UtteranceLike | null } = { utterance: null };
  let voicesWait: Promise<void> | null = null;
  /** An attempt with an empty voice list already came back silent on this browser. */
  let langOnlySilent = false;
  /** Voices (by name + lang) that failed on this device: later words skip them instead of failing again. */
  const failedVoices = new Set<string>();
  const voiceKey = (v: VoiceLike) => `${v.name}|${v.lang}`;

  // Ask for the list right away: Chrome only starts loading voices on the first getVoices() call, so by the
  // first tap the list is usually ready and the word is spoken synchronously inside the tap.
  try {
    synth?.getVoices();
  } catch {
    // ignore
  }

  const waitForVoices = (s: SynthLike): Promise<void> => {
    voicesWait ??= new Promise<void>((resolve) => {
      let done = false;
      const since = deps.now();
      const finish = () => {
        if (done) return;
        done = true;
        s.removeEventListener?.('voiceschanged', finish);
        resolve();
      };
      const poll = () => {
        if (done) return;
        let ready = false;
        try {
          ready = s.getVoices().length > 0;
        } catch {
          // keep waiting
        }
        if (ready || deps.now() - since >= VOICES_WAIT_MS) finish();
        else deps.setTimeout(poll, VOICES_POLL_MS);
      };
      s.addEventListener?.('voiceschanged', finish);
      deps.setTimeout(poll, VOICES_POLL_MS);
    }).finally(() => {
      voicesWait = null;
    });
    return voicesWait;
  };

  const stopCurrent = () => {
    const settle = settleCurrent;
    settleCurrent = null;
    settle?.('interrupted');
  };

  const engineBusy = (s: SynthLike): boolean => {
    try {
      return s.speaking === true || s.pending === true;
    } catch {
      return false;
    }
  };

  const hardCancel = () => {
    try {
      synth?.cancel();
    } catch {
      // ignore
    }
  };

  /**
   * Android Chrome keeps `speaking` true for a while after our word ended; cancelling then would only cost the
   * cancel gap for nothing. So when our own last word ended (or the inaudible warm-up was just queued) less than
   * STALE_SPEAKING_MS ago and nothing of ours is in flight, `speaking` is treated as stale. A foreign utterance
   * (another speaker instance, e.g. /check-sound) is still cancelled.
   */
  let ownInFlight = false;
  let lastQuietAt = -Infinity;
  let warmed = false;
  let warmWaiting = false;
  /** When cancelIfBusy last cancelled the engine (T116: an outside cancel() right before speak must keep the gap). */
  let hardCancelAt = -Infinity;
  const markQuiet = () => {
    ownInFlight = false;
    lastQuietAt = deps.now();
  };

  /** Cancels the engine only when it is busy with our word (see CANCEL_GAP_MS). Returns true when it cancelled. */
  const cancelIfBusy = (): boolean => {
    if (!synth || !engineBusy(synth)) return false;
    if (!ownInFlight && synth.pending !== true && deps.now() - lastQuietAt < STALE_SPEAKING_MS) return false;
    ownInFlight = false;
    hardCancel();
    hardCancelAt = deps.now();
    return true;
  };

  const cancel = () => {
    stopCurrent();
    live.utterance = null;
    cancelIfBusy();
  };

  return {
    supported: synth !== null,
    cancel,
    warmUp() {
      if (!synth || warmed) return;
      try {
        if (synth.speaking === true || synth.pending === true) {
          warmed = true;
          return; // already awake
        }
        const voices = synth.getVoices();
        if (voices.length === 0) {
          // Android Chrome fills the list late: warm up with a real English voice once it arrives.
          if (!warmWaiting) {
            warmWaiting = true;
            synth.addEventListener?.('voiceschanged', () => {
              warmWaiting = false;
              this.warmUp();
            });
          }
          return;
        }
        warmed = true;
        const voice = pickEnglishVoice(voices);
        if (!voice) return; // no English voice: nothing to wake (and no lang-only blip on a Korean default)
        const u = deps.createUtterance('a');
        u.lang = SPEECH_LANG;
        u.volume = 0;
        u.rate = 2;
        u.voice = voice;
        u.onstart = null;
        u.onend = null;
        u.onerror = null;
        trace('웜업', voiceLabel(voice));
        lastQuietAt = deps.now();
        synth.speak(u);
      } catch {
        // warm-up is best effort
      }
    },
    speak(text, rate = 'normal') {
      if (!synth) return Promise.resolve('unsupported');
      stopCurrent();
      // T116: speaker.cancel() (e.g. the talk screen moving to the next turn) may have cancelled just before this;
      // speaking in the same task would be dropped by Chrome Android and cost START_WAIT_MS.
      const cancelled = cancelIfBusy() || deps.now() - hardCancelAt < CANCEL_GAP_MS;

      return new Promise<SpeakResult>((resolve) => {
        let settled = false;
        const timers: unknown[] = [];
        const later = (cb: () => void, ms: number) => {
          const id = deps.setTimeout(cb, ms);
          timers.push(id);
          return id;
        };
        const settle = (result: SpeakResult) => {
          if (settled) return;
          settled = true;
          for (const t of timers) deps.clearTimeout(t);
          if (settleCurrent === settle) settleCurrent = null;
          live.utterance = null;
          trace('판정', result);
          resolve(result);
        };
        settleCurrent = settle;

        /** Failure of one attempt; why decides the result when no English voice is left to try. */
        type Failure = { kind: 'silent' } | { kind: 'interrupted' } | { kind: 'error'; code: string };

        /**
         * One utterance. `voice` null = lang only, used only when the list is empty (we cannot tell which voice
         * the engine would use; with a list we never speak without an English voice, because a Korean default
         * voice reads English letter by letter).
         */
        const attempt = (voice: VoiceLike | null, onFail: (f: Failure) => void) => {
          if (settled) return;
          let started = false;
          let speakAt = 0;
          let failed = false;
          const timer: { id: unknown } = { id: null };
          const fail = (f: Failure) => {
            if (settled || failed) return;
            failed = true;
            if (timer.id !== null) deps.clearTimeout(timer.id);
            trace('실패', `${voiceLabel(voice)}: ${f.kind === 'error' ? f.code : f.kind}`);
            onFail(f);
          };
          try {
            const utterance = deps.createUtterance(text);
            live.utterance = utterance;
            utterance.lang = SPEECH_LANG;
            utterance.rate = SPEECH_RATE_VALUES[rate];
            utterance.voice = voice;
            ownInFlight = true;
            utterance.onstart = () => {
              if (settled || failed || started) return;
              started = true;
              trace('start');
              if (timer.id !== null) deps.clearTimeout(timer.id);
              timer.id = later(() => {
                settle('timeout');
              }, speechTimeoutMs(text));
            };
            utterance.onend = () => {
              markQuiet();
              if (settled || failed) return;
              trace('end');
              if (!started || deps.now() - speakAt < MIN_SPOKEN_MS) {
                fail({ kind: 'silent' });
                return;
              }
              if (!voice) langOnlySilent = false;
              settle('spoken');
            };
            utterance.onerror = (event) => {
              markQuiet();
              if (settled || failed) return; // our own cancel settles first, so this is not ours
              const code = event.error ?? '';
              trace('error', code);
              fail(code === 'interrupted' || code === 'canceled' ? { kind: 'interrupted' } : { kind: 'error', code });
            };
            timer.id = later(() => {
              if (!started) fail({ kind: 'silent' });
            }, START_WAIT_MS);
            // A queue left paused (page was in the background) would hold the word forever.
            try {
              if (synth.paused === true) synth.resume?.();
            } catch {
              // ignore
            }
            trace('speak', voiceLabel(voice));
            speakAt = deps.now();
            synth.speak(utterance);
          } catch {
            settle('error');
          }
        };

        /** Clears the engine after a failed attempt and runs `next` after the cancel gap (never same task). */
        const afterGap = (next: () => void) => {
          cancelIfBusy();
          later(next, CANCEL_GAP_MS);
        };

        const resultOf = (f: Failure, hadList: boolean): SpeakResult => {
          if (f.kind === 'interrupted') return 'interrupted'; // a cancel signal, never reading mode
          if (!hadList) return 'blocked';
          if (f.kind === 'silent') return 'no_voice';
          return NO_VOICE_ERRORS.has(f.code) ? 'no_voice' : 'error';
        };

        const start = (voices: readonly VoiceLike[]) => {
          if (settled) return;
          if (voices.length === 0) {
            // An empty list can still speak with lang only on some devices.
            if (langOnlySilent) {
              settle('blocked'); // already proved silent: do not make the child wait again
              return;
            }
            attempt(null, (f) => {
              if (f.kind !== 'interrupted') langOnlySilent = true;
              hardCancel();
              settle(resultOf(f, false));
            });
            return;
          }
          const all = englishVoices(voices);
          const candidates = all.filter((v) => !failedVoices.has(voiceKey(v)));
          // A list without (working) English cannot speak English: this device needs an English TTS voice.
          if (candidates.length === 0) {
            trace('영어 음성 없음', all.length > 0 ? '모두 실패했던 음성' : `목록 ${String(voices.length)}개`);
            settle('no_voice');
            return;
          }
          const tryAt = (i: number, retriedSame: boolean) => {
            const voice = candidates[i];
            if (!voice) return;
            attempt(voice, (f) => {
              // 'not-allowed' is about user activation, not the voice: the next tap may use it.
              if (f.kind === 'silent' || (f.kind === 'error' && f.code !== 'not-allowed')) failedVoices.add(voiceKey(voice));
              const next = candidates[i + 1];
              if (next && i + 1 < MAX_VOICE_ATTEMPTS) {
                afterGap(() => {
                  tryAt(i + 1, retriedSame);
                });
              } else if (f.kind === 'interrupted' && !retriedSame) {
                // Cut off by someone else and no other English voice: try this one once more.
                afterGap(() => {
                  tryAt(i, true);
                });
              } else {
                hardCancel();
                settle(resultOf(f, true));
              }
            });
          };
          tryAt(0, false);
        };

        const begin = () => {
          if (settled) return;
          let voices: readonly VoiceLike[];
          try {
            voices = synth.getVoices();
          } catch {
            voices = [];
          }
          if (voices.length > 0) {
            // Synchronous when nothing was cancelled: keeps the call inside the tap handler.
            start(voices);
            return;
          }
          void waitForVoices(synth).then(() => {
            let late: readonly VoiceLike[] = [];
            try {
              late = synth.getVoices();
            } catch {
              // keep empty
            }
            start(late);
          });
        };

        if (cancelled) later(begin, CANCEL_GAP_MS);
        else begin();
      });
    },
  };
}

/** Real browser dependencies, or null where speechSynthesis is missing (typeof window guard). */
export function browserSpeechDeps(): SpeakerDeps | null {
  if (typeof window === 'undefined') return null;
  let real: SpeechSynthesis | undefined;
  try {
    real = 'speechSynthesis' in window ? window.speechSynthesis : undefined;
  } catch {
    return null;
  }
  if (!real || typeof window.SpeechSynthesisUtterance !== 'function') return null;
  const s = real;
  // Real voices and utterances are passed through untouched; the *Like types are structural subsets.
  const synth: SynthLike = {
    getVoices: () => s.getVoices(),
    speak: (u) => {
      s.speak(u as unknown as SpeechSynthesisUtterance);
    },
    cancel: () => {
      s.cancel();
    },
    get speaking() {
      return s.speaking;
    },
    get pending() {
      return s.pending;
    },
    get paused() {
      return s.paused;
    },
    resume: () => {
      s.resume();
    },
    addEventListener: (type, cb) => {
      s.addEventListener(type, cb);
    },
    removeEventListener: (type, cb) => {
      s.removeEventListener(type, cb);
    },
  };
  return {
    synth,
    createUtterance: (text) => new window.SpeechSynthesisUtterance(text) as unknown as UtteranceLike,
    setTimeout: (cb, ms) => window.setTimeout(cb, ms),
    clearTimeout: (handle) => {
      window.clearTimeout(typeof handle === 'number' ? handle : undefined);
    },
    now: () => (typeof performance !== 'undefined' ? performance.now() : Date.now()),
  };
}

/** A speaker for this browser; unsupported (reading mode) when speechSynthesis is missing. */
export function createBrowserSpeaker(trace?: SpeechTrace): Speaker {
  return createSpeaker(
    browserSpeechDeps() ?? {
      synth: null,
      createUtterance: () => {
        throw new Error('speech unsupported');
      },
      setTimeout: () => null,
      clearTimeout: () => undefined,
      now: () => 0,
    },
    trace,
  );
}

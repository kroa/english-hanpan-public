/**
 * Short, cheerful effect sounds generated with Web Audio.
 * Recipes are plain data so they can be unit-tested; nothing here touches the DOM.
 * Rule: no punishing sounds. "retry" is a soft, rising two-note chime, never a buzzer.
 */

export type SoundKind = 'tap' | 'correct' | 'retry' | 'celebrate' | 'streak' | 'sticker';

export interface Tone {
  /** Start frequency in Hz. */
  readonly freq: number;
  /** Optional end frequency for a gentle glide. */
  readonly slideTo?: number;
  /** Offset from the play call, in seconds. */
  readonly start: number;
  /** Length in seconds. */
  readonly duration: number;
  /** Peak gain, 0..1. Kept low so nothing is startling. */
  readonly gain: number;
  readonly type: 'sine' | 'triangle';
}

export const SOUND_RECIPES: Readonly<Record<SoundKind, readonly Tone[]>> = {
  tap: [{ freq: 660, slideTo: 880, start: 0, duration: 0.07, gain: 0.12, type: 'triangle' }],
  correct: [
    { freq: 784, start: 0, duration: 0.1, gain: 0.16, type: 'triangle' },
    { freq: 1047, start: 0.09, duration: 0.18, gain: 0.16, type: 'triangle' },
  ],
  retry: [
    { freq: 440, start: 0, duration: 0.12, gain: 0.1, type: 'sine' },
    { freq: 523, start: 0.12, duration: 0.16, gain: 0.1, type: 'sine' },
  ],
  /** Streak chip on the result screen: two quick rising notes (120ms), apart from "correct" and the star sounds. */
  streak: [
    { freq: 880, start: 0, duration: 0.06, gain: 0.14, type: 'triangle' },
    { freq: 1175, start: 0.06, duration: 0.06, gain: 0.14, type: 'triangle' },
  ],
  /** New sticker (sticker-screens.md 0절): rising C-E-G, 300ms in all, once even for several stickers. */
  sticker: [
    { freq: 1047, start: 0, duration: 0.1, gain: 0.14, type: 'triangle' },
    { freq: 1319, start: 0.09, duration: 0.1, gain: 0.14, type: 'triangle' },
    { freq: 1568, start: 0.18, duration: 0.12, gain: 0.15, type: 'triangle' },
  ],
  celebrate: [
    { freq: 523, start: 0, duration: 0.1, gain: 0.14, type: 'triangle' },
    { freq: 659, start: 0.09, duration: 0.1, gain: 0.14, type: 'triangle' },
    { freq: 784, start: 0.18, duration: 0.1, gain: 0.14, type: 'triangle' },
    { freq: 1047, slideTo: 1175, start: 0.27, duration: 0.3, gain: 0.16, type: 'triangle' },
  ],
};

/** Total length of a recipe in seconds. */
export function recipeDuration(tones: readonly Tone[]): number {
  return tones.reduce((end, t) => Math.max(end, t.start + t.duration), 0);
}

/* Minimal structural types so tests can pass a fake context. */
interface ParamLike {
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
}
interface NodeLike {
  connect(destination: never): unknown;
}
export interface OscillatorLike extends NodeLike {
  type: OscillatorType;
  readonly frequency: ParamLike;
  start(when: number): void;
  stop(when: number): void;
}
export interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}
export interface AudioContextLike {
  readonly currentTime: number;
  readonly destination: unknown;
  readonly state: string;
  resume(): Promise<void>;
  createOscillator(): OscillatorLike;
  createGain(): GainLike;
}

const SILENT = 0.0001;

/** Schedule every tone of a recipe on the given context. Returns how many oscillators started. */
export function scheduleTones(ctx: AudioContextLike, tones: readonly Tone[]): number {
  const now = ctx.currentTime;
  for (const tone of tones) {
    const t0 = now + tone.start;
    const t1 = t0 + tone.duration;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = tone.type;
    osc.frequency.setValueAtTime(tone.freq, t0);
    if (tone.slideTo !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(tone.slideTo, t1);
    }
    // Quick attack, smooth release: no clicks.
    amp.gain.setValueAtTime(SILENT, t0);
    amp.gain.linearRampToValueAtTime(tone.gain, t0 + 0.01);
    amp.gain.exponentialRampToValueAtTime(SILENT, t1);
    osc.connect(amp as never);
    amp.connect(ctx.destination as never);
    osc.start(t0);
    osc.stop(t1 + 0.02);
  }
  return tones.length;
}

export interface SoundPlayer {
  /** Plays a sound unless muted. Returns true when something was scheduled. */
  play: (kind: SoundKind, muted: boolean) => boolean;
  /**
   * Call from inside a tap handler (시작!, 오늘의 한 판): builds the AudioContext and resumes it while the browser
   * still counts the user gesture, so later sounds (e.g. the result screen's timed celebrate) are not blocked by the
   * autoplay policy. Does nothing while muted. Returns true when a context is ready.
   */
  unlock: (muted: boolean) => boolean;
}

/**
 * Creates a player that lazily builds its AudioContext on the first unmuted play
 * (browsers only allow audio after a user gesture). When muted, no context is created.
 */
export function createSoundPlayer(createContext: () => AudioContextLike | null): SoundPlayer {
  let ctx: AudioContextLike | null = null;
  const ready = (): AudioContextLike | null => {
    ctx ??= createContext();
    // 'suspended' (autoplay policy) and iOS 'interrupted' (call, other app) both need resume() inside a gesture.
    if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') {
      void ctx.resume().catch(() => undefined);
    }
    return ctx;
  };
  return {
    play(kind, muted) {
      if (muted) {
        return false;
      }
      const c = ready();
      if (!c) {
        return false;
      }
      return scheduleTones(c, SOUND_RECIPES[kind]) > 0;
    },
    unlock(muted) {
      if (muted) {
        return false;
      }
      return ready() !== null;
    },
  };
}

/** Real browser context factory; returns null where Web Audio is unavailable. */
export function createBrowserAudioContext(): AudioContextLike | null {
  if (typeof window === 'undefined' || typeof window.AudioContext !== 'function') {
    return null;
  }
  try {
    return new window.AudioContext();
  } catch {
    return null;
  }
}

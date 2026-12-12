import { describe, expect, it, vi } from 'vitest';
import {
  CANCEL_GAP_MS,
  DEFAULT_SPEECH_RATE,
  MIN_SPOKEN_MS,
  SLOW_BUTTON_RATE,
  WORD_SLOW_BUTTON_RATE,
  WORD_SPEECH_RATE,
  SPEECH_RATE_VALUES,
  START_WAIT_MS,
  VOICES_POLL_MS,
  VOICES_WAIT_MS,
  browserSpeechDeps,
  createBrowserSpeaker,
  createSpeaker,
  needsReadingMode,
  parseVoiceLang,
  detectBrowserEnv,
  englishVoices,
  pickEnglishVoice,
  soundFixFor,
  speechTimeoutMs,
  type SpeakResult,
  type SpeakerDeps,
  type UtteranceLike,
  type VoiceLike,
} from './speech';

const voice = (lang: string, name: string, localService = true): VoiceLike => ({ lang, name, localService, default: false });
const US_LOCAL = voice('en-US', 'Samantha');
const US_REMOTE = voice('en-US', 'Google US English', false);
const GB_LOCAL = voice('en-GB', 'Daniel');
const KO = voice('ko-KR', 'Yuna');

/**
 * Fake speechSynthesis + timers + clock. Utterances start and end only when the test says so; the engine is
 * "speaking" from speak() until the utterance ends, errors or is cancelled, like a real one.
 */
function fakeEnv(initialVoices: readonly VoiceLike[] = [US_LOCAL]) {
  let voices = initialVoices;
  const spoken: UtteranceLike[] = [];
  const listeners = new Set<() => void>();
  const timers = new Map<number, { cb: () => void; at: number }>();
  let nextTimer = 1;
  let clock = 0;
  let busy = 0;
  const synth = {
    getVoices: vi.fn(() => voices),
    speak: vi.fn((u: UtteranceLike) => {
      spoken.push(u);
      busy += 1;
    }),
    cancel: vi.fn(() => {
      busy = 0;
    }),
    get speaking() {
      return busy > 0;
    },
    get pending() {
      return false;
    },
    paused: false,
    resume: vi.fn(),
    addEventListener: vi.fn((_t: 'voiceschanged', cb: () => void) => {
      listeners.add(cb);
    }),
    removeEventListener: vi.fn((_t: 'voiceschanged', cb: () => void) => {
      listeners.delete(cb);
    }),
  };
  const delays: number[] = [];
  const deps: SpeakerDeps = {
    synth,
    createUtterance: (text) => ({ text, lang: '', rate: 0, voice: null, onstart: null, onend: null, onerror: null }),
    setTimeout: (cb, ms) => {
      const id = nextTimer++;
      timers.set(id, { cb, at: clock + ms });
      delays.push(ms);
      return id;
    },
    clearTimeout: (id) => {
      timers.delete(id as number);
    },
    now: () => clock,
  };
  const last = () => {
    const u = spoken[spoken.length - 1];
    if (!u) throw new Error('nothing spoken');
    return u;
  };
  /** Moves the clock and runs every timer that came due. */
  const advance = (ms: number) => {
    clock += ms;
    for (;;) {
      const due = [...timers.entries()].filter(([, t]) => t.at <= clock).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      timers.delete(due[0]);
      due[1].cb();
    }
  };
  return {
    synth,
    deps,
    spoken,
    delays,
    last,
    advance,
    /** A real engine saying the last word: start, ~400ms of audio, end. */
    play: (ms = 400) => {
      const u = last();
      u.onstart?.();
      advance(ms);
      busy = Math.max(0, busy - 1);
      u.onend?.();
    },
    /** The engine reports an error for the last word and goes idle. */
    fail: (error: string) => {
      busy = Math.max(0, busy - 1);
      last().onerror?.({ error });
    },
    setVoices: (v: readonly VoiceLike[]) => {
      voices = v;
    },
    fireVoicesChanged: () => {
      for (const cb of [...listeners]) cb();
    },
    listenerCount: () => listeners.size,
    /** Runs every pending timer once, whatever its delay. */
    runTimers: () => {
      const pending = [...timers.values()];
      timers.clear();
      for (const t of pending) t.cb();
    },
    pendingTimers: () => timers.size,
  };
}
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('pickEnglishVoice', () => {
  it('prefers on-device voices (en-US, then other English), network voices last (en-US, then other English)', () => {
    const gbRemote = voice('en-GB', 'Google UK', false);
    expect(pickEnglishVoice([KO, GB_LOCAL, US_REMOTE, US_LOCAL])).toBe(US_LOCAL);
    expect(pickEnglishVoice([KO, US_REMOTE, GB_LOCAL])).toBe(GB_LOCAL);
    expect(pickEnglishVoice([KO, gbRemote, US_REMOTE])).toBe(US_REMOTE);
    expect(pickEnglishVoice([KO, gbRemote])).toBe(gbRemote);
    expect(englishVoices([KO, gbRemote, US_REMOTE, GB_LOCAL, US_LOCAL])).toEqual([US_LOCAL, GB_LOCAL, US_REMOTE, gbRemote]);
  });

  it('Korean Windows PC: [Heami ko-KR default, Google US English remote, Zira en-US local] -> Zira', () => {
    const heami = { ...voice('ko-KR', 'Microsoft Heami - Korean (Korean)'), default: true };
    const google = voice('en-US', 'Google US English', false);
    const zira = voice('en-US', 'Microsoft Zira - English (United States)');
    expect(pickEnglishVoice([heami, google, zira])).toBe(zira);
    expect(englishVoices([heami, google, zira])).toEqual([zira, google]); // never Heami
  });

  it('accepts underscore and lower-case tags (Android) and plain "en"', () => {
    const android = voice('en_US', 'android');
    expect(pickEnglishVoice([KO, android])).toBe(android);
    const plain = voice('en', 'plain');
    expect(pickEnglishVoice([plain])).toBe(plain);
  });

  it('Samsung / Android forms: "eng_USA", "eng-usa", "EN-us", extra subtags', () => {
    expect(parseVoiceLang('eng_USA')).toEqual({ language: 'eng', region: 'usa' });
    expect(parseVoiceLang(' EN-us-x-sfg-local ')).toEqual({ language: 'en', region: 'us' });
    const samsung = voice('eng_USA', 'samsung-us');
    const samsungGb = voice('eng-GBR', 'samsung-gb');
    expect(pickEnglishVoice([KO, samsungGb, samsung])).toBe(samsung);
    expect(pickEnglishVoice([KO, samsungGb])).toBe(samsungGb);
    expect(pickEnglishVoice([voice('EN-us-x-sfg-local', 'google')])?.name).toBe('google');
    // not English: "eng"-like prefixes of other languages are not matched
    expect(pickEnglishVoice([voice('kor_KOR', 'ko'), voice('es-US', 'es')])).toBeNull();
  });

  it('returns null without English voices', () => {
    expect(pickEnglishVoice([])).toBeNull();
    expect(pickEnglishVoice([KO, voice('fr-FR', 'Amelie')])).toBeNull();
  });
});

describe('rates and limits', () => {
  it('normal and slow ("천천히"), 1~2학년 starts slow', () => {
    expect(SPEECH_RATE_VALUES.normal).toBe(1);
    expect(SPEECH_RATE_VALUES.slow).toBeLessThan(1);
    expect(DEFAULT_SPEECH_RATE).toEqual({ '1-2': 'slow', '3-4': 'normal', '5-6': 'normal' });
    expect(SLOW_BUTTON_RATE).toEqual({ '1-2': 'slower', '3-4': 'slow', '5-6': 'slow' });
    expect(SPEECH_RATE_VALUES.slower).toBeLessThan(SPEECH_RATE_VALUES.slow);
  });

  it('word rate per grade: 1학년 slow, 2~6학년 normal; the button is one step slower', () => {
    expect(WORD_SPEECH_RATE).toEqual({ 1: 'slow', 2: 'normal', 3: 'normal', 4: 'normal', 5: 'normal', 6: 'normal' });
    expect(WORD_SLOW_BUTTON_RATE).toEqual({ 1: 'slower', 2: 'slow', 3: 'slow', 4: 'slow', 5: 'slow', 6: 'slow' });
  });

  it('timeout grows with text length and is capped at 6s', () => {
    expect(speechTimeoutMs('')).toBe(1500);
    expect(speechTimeoutMs('dog')).toBe(1950);
    expect(speechTimeoutMs('x'.repeat(100))).toBe(6000);
  });

  it.each<[SpeakResult, boolean]>([
    ['unsupported', true],
    ['blocked', true],
    ['no_voice', true],
    ['error', true],
    ['spoken', false],
    ['interrupted', false],
    ['timeout', false],
  ])('reading mode after %s: %s', (result, expected) => {
    expect(needsReadingMode(result)).toBe(expected);
  });

  it('notice wording by env: PC -> Chrome/Edge; Brave phone -> another browser; phone -> browser or TTS settings', () => {
    const pc = { brave: false, mobile: false };
    const bravePc = { brave: true, mobile: false };
    const bravePhone = { brave: true, mobile: true };
    for (const r of ['unsupported', 'blocked', 'no_voice', 'error'] as const) {
      expect(soundFixFor(r, pc)).toBe('browserPc');
      expect(soundFixFor(r, bravePc)).toBe('browserPc');
      expect(soundFixFor(r, bravePhone)).toBe('browser');
    }
    for (const r of ['spoken', 'interrupted', 'timeout'] as const) expect(soundFixFor(r, bravePc)).toBeNull();
  });

  it('detectBrowserEnv: Brave flag, phone UA or coarse pointer; never throws', () => {
    const desktopUa = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36';
    const androidUa = 'Mozilla/5.0 (Linux; Android 14; SM-F936N) AppleWebKit/537.36 Chrome/131 Mobile Safari/537.36';
    expect(detectBrowserEnv({ userAgent: desktopUa }, () => false)).toEqual({ brave: false, mobile: false });
    expect(detectBrowserEnv({ userAgent: desktopUa, brave: {} } as { userAgent: string }, () => false)).toEqual({
      brave: true,
      mobile: false,
    });
    expect(detectBrowserEnv({ userAgent: androidUa }, () => false)).toEqual({ brave: false, mobile: true });
    expect(detectBrowserEnv({ userAgent: 'Macintosh' }, () => true).mobile).toBe(true); // iPadOS
    expect(detectBrowserEnv(undefined, () => false)).toEqual({ brave: false, mobile: false });
    expect(
      detectBrowserEnv({ userAgent: desktopUa }, () => {
        throw new Error('no matchMedia');
      }),
    ).toEqual({ brave: false, mobile: true });
  });

  it('notice suggests another browser or the phone TTS settings', () => {
    expect(soundFixFor('unsupported')).toBe('browser');
    expect(soundFixFor('blocked')).toBe('browser');
    expect(soundFixFor('no_voice')).toBe('device');
    expect(soundFixFor('error')).toBe('device');
    for (const r of ['spoken', 'interrupted', 'timeout'] as const) expect(soundFixFor(r)).toBeNull();
  });
});

describe('createSpeaker: normal path', () => {
  it('without speechSynthesis: unsupported, never throws', async () => {
    const speaker = createSpeaker({ ...fakeEnv().deps, synth: null });
    expect(speaker.supported).toBe(false);
    await expect(speaker.speak('dog')).resolves.toBe('unsupported');
    expect(() => {
      speaker.cancel();
    }).not.toThrow();
  });

  it('asks for the voice list as soon as it is created (Chrome loads voices on the first call)', () => {
    const env = fakeEnv();
    createSpeaker(env.deps);
    expect(env.synth.getVoices).toHaveBeenCalledTimes(1);
  });

  it('spoken: synchronous speak inside the call with en-US, voice and rate; start then end', async () => {
    const env = fakeEnv([KO, US_LOCAL]);
    const speaker = createSpeaker(env.deps);
    expect(speaker.supported).toBe(true);
    const done = speaker.speak('dog', 'slow');
    expect(env.synth.speak).toHaveBeenCalledTimes(1); // same tick: iOS user-gesture rule
    expect(env.synth.cancel).not.toHaveBeenCalled(); // idle engine: no cancel right before speak (Chrome Android)
    expect(env.last()).toMatchObject({ text: 'dog', lang: 'en-US', rate: SPEECH_RATE_VALUES.slow, voice: US_LOCAL });
    env.play();
    await expect(done).resolves.toBe('spoken');
    expect(env.pendingTimers()).toBe(0);
  });

  it('defaults to normal rate', () => {
    const env = fakeEnv();
    void createSpeaker(env.deps).speak('cat');
    expect(env.last().rate).toBe(1);
  });

  it('T116: cancel() of a playing word right before speak still waits the gap (talk next turn)', () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    void speaker.speak('dog');
    env.last().onstart?.();
    speaker.cancel();
    expect(env.synth.cancel).toHaveBeenCalledTimes(1);
    void speaker.speak('cat');
    expect(env.synth.speak).toHaveBeenCalledTimes(1); // not in the same task as cancel()
    env.advance(CANCEL_GAP_MS);
    expect(env.spoken.map((u) => u.text)).toEqual(['dog', 'cat']);
  });

  it('a paused queue is resumed before speaking', () => {
    const env = fakeEnv();
    env.synth.paused = true;
    void createSpeaker(env.deps).speak('cat');
    expect(env.synth.resume).toHaveBeenCalledTimes(1);
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
  });

  it('a new word while one is playing: cancels, waits the gap, then speaks; old one resolves interrupted', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    const first = speaker.speak('dog');
    const firstUtterance = env.last();
    firstUtterance.onstart?.();
    const second = speaker.speak('cat');
    expect(env.synth.cancel).toHaveBeenCalledTimes(1);
    await expect(first).resolves.toBe('interrupted');
    expect(env.synth.speak).toHaveBeenCalledTimes(1); // not in the same task as cancel()
    env.advance(CANCEL_GAP_MS - 1);
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
    env.advance(1);
    expect(env.spoken.map((u) => u.text)).toEqual(['dog', 'cat']);
    // the browser fires onerror('interrupted') for the cancelled one later: ignored
    firstUtterance.onerror?.({ error: 'interrupted' });
    env.play();
    await expect(second).resolves.toBe('spoken');
  });

  it('a newer word during the cancel gap supersedes the waiting one', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    void speaker.speak('dog');
    const second = speaker.speak('cat');
    const third = speaker.speak('fox');
    await expect(second).resolves.toBe('interrupted');
    env.advance(CANCEL_GAP_MS);
    expect(env.spoken.map((u) => u.text)).toEqual(['dog', 'fox']);
    env.play();
    await expect(third).resolves.toBe('spoken');
  });

  it('cancel() stops the current word', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    const p = speaker.speak('dog');
    speaker.cancel();
    await expect(p).resolves.toBe('interrupted');
    expect(env.synth.cancel).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['synthesis-failed', 'error'],
    ['not-allowed', 'error'],
    ['language-unavailable', 'no_voice'],
    ['voice-unavailable', 'no_voice'],
    ['synthesis-unavailable', 'no_voice'],
    [undefined, 'error'],
  ] as const)('onerror %s -> %s', async (error, expected) => {
    const env = fakeEnv();
    const p = createSpeaker(env.deps).speak('dog');
    env.last().onerror?.(error === undefined ? {} : { error });
    await expect(p).resolves.toBe(expected);
  });

  it('not-allowed (no user activation) leaves the speaker usable: the next tap speaks', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    const p = speaker.speak('dog');
    env.fail('not-allowed');
    await expect(p).resolves.toBe('error');
    const again = speaker.speak('dog');
    env.play();
    await expect(again).resolves.toBe('spoken');
    expect(env.pendingTimers()).toBe(0);
  });

  it('started but no onend: timeout counted from the start (may have spoken, no reading mode)', async () => {
    const env = fakeEnv();
    const p = createSpeaker(env.deps).speak('dog');
    env.advance(1000);
    env.last().onstart?.();
    env.advance(speechTimeoutMs('dog') - 1);
    env.advance(1);
    const result = await p;
    expect(result).toBe('timeout');
    expect(needsReadingMode(result)).toBe(false);
    env.last().onend?.(); // late end changes nothing
    await expect(p).resolves.toBe('timeout');
  });

  it('speak() throwing -> error', async () => {
    const env = fakeEnv();
    env.synth.speak.mockImplementation(() => {
      throw new Error('boom');
    });
    await expect(createSpeaker(env.deps).speak('dog')).resolves.toBe('error');
  });

  it('voices but none English -> no_voice at once, nothing spoken', async () => {
    const env = fakeEnv([KO]);
    await expect(createSpeaker(env.deps).speak('dog')).resolves.toBe('no_voice');
    expect(env.synth.speak).not.toHaveBeenCalled();
  });
});

/** Galaxy Fold4 (Chrome and Brave): no sound and no reading mode. The engine must prove it really played. */
describe('createSpeaker: silent engine with an English voice (device)', () => {
  it('speak() produces no event at all -> no_voice after START_WAIT_MS, queue cancelled', async () => {
    const env = fakeEnv();
    const p = createSpeaker(env.deps).speak('dog');
    env.advance(START_WAIT_MS - 1);
    expect(env.synth.cancel).not.toHaveBeenCalled();
    env.advance(1);
    const result = await p;
    expect(result).toBe('no_voice');
    expect(needsReadingMode(result)).toBe(true);
    expect(soundFixFor(result)).toBe('device');
    expect(env.synth.cancel).toHaveBeenCalled();
  });

  it('onend at once without onstart -> no_voice', async () => {
    const env = fakeEnv();
    const p = createSpeaker(env.deps).speak('dog');
    env.advance(10);
    env.last().onend?.();
    await expect(p).resolves.toBe('no_voice');
    expect(env.pendingTimers()).toBe(0);
  });

  it('onstart then onend within 150ms -> no_voice; exactly 150ms -> spoken (boundary)', async () => {
    const fastEnv = fakeEnv();
    const fast = createSpeaker(fastEnv.deps).speak('dog');
    fastEnv.play(MIN_SPOKEN_MS - 1);
    await expect(fast).resolves.toBe('no_voice');
    const okEnv = fakeEnv();
    const ok = createSpeaker(okEnv.deps).speak('dog');
    okEnv.play(MIN_SPOKEN_MS);
    await expect(ok).resolves.toBe('spoken');
  });

  it('a slow engine that starts just inside the window still speaks (no false reading mode)', async () => {
    const env = fakeEnv();
    const p = createSpeaker(env.deps).speak('dog');
    env.advance(START_WAIT_MS - 1);
    env.play();
    await expect(p).resolves.toBe('spoken');
  });
});

/** Brave: empty voice list and silence. Lang-only attempt must prove it played; the notice suggests a browser. */
describe('createSpeaker: empty voice list (browser)', () => {
  async function langOnlyAttempt() {
    const env = fakeEnv([]);
    const speaker = createSpeaker(env.deps);
    const p = speaker.speak('dog');
    expect(env.synth.speak).not.toHaveBeenCalled();
    env.advance(VOICES_WAIT_MS); // the 1s voice wait
    await flush();
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
    expect(env.last()).toMatchObject({ voice: null, lang: 'en-US' });
    return { env, speaker, p };
  }

  it('late voice list: waits for voiceschanged, then speaks with the English voice', async () => {
    const env = fakeEnv([]);
    const p = createSpeaker(env.deps).speak('dog');
    expect(env.synth.speak).not.toHaveBeenCalled();
    expect(env.delays).toEqual([VOICES_POLL_MS]);
    env.setVoices([US_REMOTE]);
    env.fireVoicesChanged();
    await flush();
    expect(env.last().voice).toBe(US_REMOTE);
    expect(env.listenerCount()).toBe(0);
    env.play();
    await expect(p).resolves.toBe('spoken');
  });

  it('late list without English -> no_voice (device)', async () => {
    const env = fakeEnv([]);
    const p = createSpeaker(env.deps).speak('dog');
    env.setVoices([KO]);
    env.fireVoicesChanged();
    await expect(p).resolves.toBe('no_voice');
  });

  it('voices stay empty and onstart never comes -> blocked, queue cancelled', async () => {
    const { env, p } = await langOnlyAttempt();
    env.synth.cancel.mockClear();
    env.advance(START_WAIT_MS);
    const result = await p;
    expect(result).toBe('blocked');
    expect(needsReadingMode(result)).toBe(true);
    expect(soundFixFor(result)).toBe('browser');
    expect(env.synth.cancel).toHaveBeenCalled();
  });

  it('speak() produces no event at all -> blocked (not timeout), even much later', async () => {
    const { env, p } = await langOnlyAttempt();
    env.advance(60_000);
    await expect(p).resolves.toBe('blocked');
  });

  it('onend at once without onstart -> blocked', async () => {
    const { env, p } = await langOnlyAttempt();
    env.last().onend?.();
    await expect(p).resolves.toBe('blocked');
  });

  it('an engine error with an empty list -> blocked', async () => {
    const { env, p } = await langOnlyAttempt();
    env.last().onerror?.({ error: 'synthesis-failed' });
    await expect(p).resolves.toBe('blocked');
  });

  it('a device that reads with lang only: start, then end -> spoken', async () => {
    const { env, p } = await langOnlyAttempt();
    env.play();
    await expect(p).resolves.toBe('spoken');
  });

  it('after one silent attempt the next word answers blocked right after the voice wait, without speaking', async () => {
    const { env, speaker, p } = await langOnlyAttempt();
    env.last().onend?.();
    await expect(p).resolves.toBe('blocked');
    const next = speaker.speak('cat');
    env.advance(VOICES_WAIT_MS);
    await expect(next).resolves.toBe('blocked');
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
  });

  it('a voice list that arrives after a silent attempt takes the normal path again', async () => {
    const { env, speaker, p } = await langOnlyAttempt();
    env.last().onend?.();
    await p;
    env.setVoices([US_LOCAL]);
    const next = speaker.speak('cat');
    expect(env.last()).toMatchObject({ text: 'cat', voice: US_LOCAL });
    env.play();
    await expect(next).resolves.toBe('spoken');
  });

  it('a second word while still waiting for voices supersedes the first', async () => {
    const env = fakeEnv([]);
    const speaker = createSpeaker(env.deps);
    const first = speaker.speak('dog');
    const second = speaker.speak('cat');
    await expect(first).resolves.toBe('interrupted');
    env.setVoices([US_LOCAL]);
    env.fireVoicesChanged();
    await flush();
    expect(env.spoken.map((u) => u.text)).toEqual(['cat']);
    env.play();
    await expect(second).resolves.toBe('spoken');
  });

  it('getVoices throwing is treated as an empty list', async () => {
    const env = fakeEnv();
    env.synth.getVoices.mockImplementation(() => {
      throw new Error('nope');
    });
    const p = createSpeaker(env.deps).speak('dog');
    env.advance(VOICES_WAIT_MS);
    await flush();
    expect(env.last().voice).toBeNull();
    env.play();
    await expect(p).resolves.toBe('spoken');
  });
});

describe('browser adapter', () => {
  it('no window (or no speechSynthesis): null deps, unsupported speaker', async () => {
    expect(browserSpeechDeps()).toBeNull();
    const speaker = createBrowserSpeaker();
    expect(speaker.supported).toBe(false);
    await expect(speaker.speak('dog')).resolves.toBe('unsupported');

    vi.stubGlobal('window', { SpeechSynthesisUtterance: function Utterance() {} });
    try {
      expect(browserSpeechDeps()).toBeNull();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('wraps window.speechSynthesis and SpeechSynthesisUtterance', () => {
    const real = { getVoices: vi.fn(() => [US_LOCAL]), speak: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
    class FakeUtterance {
      constructor(readonly text: string) {}
    }
    vi.stubGlobal('window', {
      speechSynthesis: real,
      SpeechSynthesisUtterance: FakeUtterance,
      setTimeout: vi.fn(() => 7),
      clearTimeout: vi.fn(),
    });
    try {
      const speaker = createBrowserSpeaker();
      expect(speaker.supported).toBe(true);
      void speaker.speak('dog');
      expect(real.cancel).not.toHaveBeenCalled(); // idle engine
      expect(real.speak).toHaveBeenCalledTimes(1);
      expect(real.speak.mock.calls[0]?.[0]).toBeInstanceOf(FakeUtterance);
      expect(real.speak.mock.calls[0]?.[0]).toMatchObject({ text: 'dog', lang: 'en-US', voice: US_LOCAL });
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('reads speaking / pending / paused live from the real engine and forwards resume()', () => {
    const real = { speaking: false, pending: true, paused: true, resume: vi.fn(), getVoices: () => [], speak: vi.fn(), cancel: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() };
    vi.stubGlobal('window', { speechSynthesis: real, SpeechSynthesisUtterance: function Utterance() {}, setTimeout: vi.fn(), clearTimeout: vi.fn() });
    try {
      const synth = browserSpeechDeps()?.synth;
      expect(synth?.pending).toBe(true);
      real.speaking = true;
      expect(synth?.speaking).toBe(true);
      expect(synth?.paused).toBe(true);
      synth?.resume?.();
      expect(real.resume).toHaveBeenCalledTimes(1);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

/**
 * PC bug (2026-11-22, Korean Windows PC, /check-sound log): Heami (ko-KR) is the default voice, the only English
 * voices are Chrome's network "Google ..." voices, and Google US English failed within ~8ms. The game went to
 * reading mode; "lang only" spoke, but with the Korean default voice (letter by letter).
 */
describe('createSpeaker: PC with a Korean default voice', () => {
  const HEAMI: VoiceLike = { lang: 'ko-KR', name: 'Microsoft Heami - Korean (Korean)', localService: true, default: true };
  const GOOGLE_US: VoiceLike = { lang: 'en-US', name: 'Google US English', localService: false, default: false };
  const GOOGLE_UK: VoiceLike = { lang: 'en-GB', name: 'Google UK English Female', localService: false, default: false };
  const ZIRA: VoiceLike = { lang: 'en-US', name: 'Microsoft Zira - English (United States)', localService: true, default: false };

  it('log replay: a /check-sound word still playing, then the game word; Google US ends in 8ms -> next English voice speaks', async () => {
    const env = fakeEnv([HEAMI, GOOGLE_US, GOOGLE_UK]);
    const trace = vi.fn();
    const speaker = createSpeaker(env.deps, trace);
    // the raw test utterance (not ours) is still playing: speaking=true
    env.synth.speak({ text: 'Hello', lang: 'en-US', rate: 1, voice: null, onstart: null, onend: null, onerror: null });
    const p = speaker.speak('apple');
    expect(env.synth.cancel).toHaveBeenCalledTimes(1); // the 12ms "error (interrupted)" in the log was that raw word
    env.advance(CANCEL_GAP_MS);
    expect(env.last()).toMatchObject({ text: 'apple', voice: GOOGLE_US });
    env.advance(8);
    env.last().onend?.(); // Google US: end without start
    env.advance(CANCEL_GAP_MS);
    expect(env.last()).toMatchObject({ text: 'apple', voice: GOOGLE_UK });
    env.play();
    await expect(p).resolves.toBe('spoken');
    expect(trace).toHaveBeenCalledWith('speak', 'Google US English / en-US / 원격');
    expect(trace).toHaveBeenCalledWith('판정', 'spoken');
  });

  it('an on-device English voice is used first, so the failing network voice is never touched', async () => {
    const env = fakeEnv([HEAMI, GOOGLE_US, ZIRA]);
    const p = createSpeaker(env.deps).speak('apple');
    expect(env.last().voice).toBe(ZIRA);
    env.play();
    await expect(p).resolves.toBe('spoken');
    expect(env.spoken.map((u) => u.voice)).toEqual([ZIRA]);
  });

  it('Google interrupted by someone else -> the next English voice is tried (not reading mode)', async () => {
    const env = fakeEnv([HEAMI, GOOGLE_US, GOOGLE_UK]);
    const p = createSpeaker(env.deps).speak('apple');
    env.fail('interrupted');
    env.advance(CANCEL_GAP_MS);
    expect(env.last().voice).toBe(GOOGLE_UK);
    env.play();
    await expect(p).resolves.toBe('spoken');
  });

  it.each(['interrupted', 'canceled'])('%s with one English voice: retried once, then "interrupted" (never reading mode)', async (code) => {
    const env = fakeEnv([HEAMI, ZIRA]);
    const p = createSpeaker(env.deps).speak('apple');
    env.fail(code);
    env.advance(CANCEL_GAP_MS);
    expect(env.spoken.map((u) => u.voice)).toEqual([ZIRA, ZIRA]);
    env.fail(code);
    const result = await p;
    expect(result).toBe('interrupted');
    expect(needsReadingMode(result)).toBe(false);
  });

  it('an unintended interrupt followed by a working retry is spoken', async () => {
    const env = fakeEnv([ZIRA]);
    const p = createSpeaker(env.deps).speak('apple');
    env.fail('interrupted');
    env.advance(CANCEL_GAP_MS);
    env.play();
    await expect(p).resolves.toBe('spoken');
  });

  it('never speaks with the Korean default voice or lang only while a voice list exists', async () => {
    const onlyKorean = fakeEnv([HEAMI]);
    await expect(createSpeaker(onlyKorean.deps).speak('apple')).resolves.toBe('no_voice');
    expect(onlyKorean.synth.speak).not.toHaveBeenCalled();

    const env = fakeEnv([HEAMI, GOOGLE_US, GOOGLE_UK]);
    const speaker = createSpeaker(env.deps);
    const p = speaker.speak('apple');
    env.advance(START_WAIT_MS); // Google US silent
    env.advance(CANCEL_GAP_MS);
    env.advance(START_WAIT_MS); // Google UK silent
    await expect(p).resolves.toBe('no_voice');
    for (const u of env.spoken) {
      expect(u.voice).not.toBeNull();
      expect(u.voice).not.toBe(HEAMI);
    }
  });

  it('English voices that failed are skipped later; when none is left the next word is no_voice at once', async () => {
    const env = fakeEnv([HEAMI, GOOGLE_US, GOOGLE_UK]);
    const speaker = createSpeaker(env.deps);
    const first = speaker.speak('apple');
    env.fail('synthesis-failed');
    env.advance(CANCEL_GAP_MS);
    env.fail('synthesis-failed');
    await expect(first).resolves.toBe('error');
    const second = speaker.speak('cat');
    await expect(second).resolves.toBe('no_voice');
    expect(env.synth.speak).toHaveBeenCalledTimes(2);
  });

  it('at most two English voices per word', async () => {
    const third: VoiceLike = { lang: 'en-AU', name: 'Google AU', localService: false, default: false };
    const env = fakeEnv([GOOGLE_US, GOOGLE_UK, third]);
    const p = createSpeaker(env.deps).speak('apple');
    env.last().onend?.();
    env.advance(CANCEL_GAP_MS);
    env.last().onend?.();
    await expect(p).resolves.toBe('no_voice');
    expect(env.spoken).toHaveLength(2);
  });
});

describe('createSpeaker: latency (tap to speak())', () => {
  it('replay after the word ended while the engine still says speaking: no cancel, no gap (was CANCEL_GAP_MS)', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    const first = speaker.speak('dog');
    env.last().onstart?.();
    env.advance(400);
    env.last().onend?.(); // our word ended, but Android keeps speaking === true for a while
    await expect(first).resolves.toBe('spoken');
    expect(env.synth.speaking).toBe(true);
    void speaker.speak('dog');
    expect(env.synth.cancel).not.toHaveBeenCalled();
    expect(env.synth.speak).toHaveBeenCalledTimes(2); // synchronous: 0ms between tap and speak()
  });

  it('silent-bug regression: a word cut off by a new tap still cancels and speaks only after the gap', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    const first = speaker.speak('dog');
    env.last().onstart?.();
    const second = speaker.speak('cat');
    expect(env.synth.cancel).toHaveBeenCalledTimes(1);
    expect(env.synth.speak).toHaveBeenCalledTimes(1); // cancel and speak never in the same task
    env.advance(CANCEL_GAP_MS - 1);
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
    env.advance(1);
    expect(env.synth.speak).toHaveBeenCalledTimes(2);
    await expect(first).resolves.toBe('interrupted');
    env.play();
    await expect(second).resolves.toBe('spoken');
  });

  it('a new word after a timed-out word still cancels (the engine may still be talking)', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    const done = speaker.speak('dog');
    env.last().onstart?.();
    env.advance(speechTimeoutMs('dog'));
    await expect(done).resolves.toBe('timeout');
    void speaker.speak('cat');
    expect(env.synth.cancel).toHaveBeenCalledTimes(1);
  });

  it('empty voice list: speaks as soon as the list shows up (poll), not after the full wait', async () => {
    const env = fakeEnv([]);
    const speaker = createSpeaker(env.deps);
    void speaker.speak('dog');
    expect(env.synth.speak).not.toHaveBeenCalled();
    env.setVoices([US_LOCAL]); // no voiceschanged event fires
    env.advance(VOICES_POLL_MS);
    await flush();
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
    expect(VOICES_POLL_MS).toBeLessThan(VOICES_WAIT_MS / 5);
  });

  it('empty voice list for good: still gives up after VOICES_WAIT_MS', async () => {
    const env = fakeEnv([]);
    const speaker = createSpeaker(env.deps);
    void speaker.speak('dog');
    env.advance(VOICES_WAIT_MS);
    await flush();
    expect(env.synth.speak).toHaveBeenCalledTimes(1); // lang-only attempt
    expect(env.last().voice).toBeNull();
  });
});

describe('createSpeaker: warm-up', () => {
  it('speaks one silent (volume 0) English utterance with the on-device voice, only once', () => {
    const env = fakeEnv([US_REMOTE, US_LOCAL]);
    const speaker = createSpeaker(env.deps);
    speaker.warmUp();
    speaker.warmUp();
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
    expect(env.last()).toMatchObject({ volume: 0, lang: 'en-US', voice: US_LOCAL });
  });

  it('a word spoken right after the warm-up is not cancelled and not delayed', async () => {
    const env = fakeEnv();
    const speaker = createSpeaker(env.deps);
    speaker.warmUp();
    const done = speaker.speak('dog');
    expect(env.synth.cancel).not.toHaveBeenCalled();
    expect(env.synth.speak).toHaveBeenCalledTimes(2);
    env.play();
    await expect(done).resolves.toBe('spoken');
  });

  it('does nothing without speechSynthesis and never throws when speak throws', () => {
    expect(() => {
      createSpeaker({ ...fakeEnv().deps, synth: null }).warmUp();
    }).not.toThrow();
    const env = fakeEnv();
    env.synth.speak.mockImplementation(() => {
      throw new Error('boom');
    });
    expect(() => {
      createSpeaker(env.deps).warmUp();
    }).not.toThrow();
  });
});

describe('createSpeaker: warm-up with a late voice list', () => {
  it('empty list: no lang-only blip; warms up with the English voice once voiceschanged arrives (once)', () => {
    const env = fakeEnv([]);
    const speaker = createSpeaker(env.deps);
    speaker.warmUp();
    speaker.warmUp();
    expect(env.synth.speak).not.toHaveBeenCalled();
    expect(env.listenerCount()).toBe(1);
    env.setVoices([US_LOCAL]);
    env.fireVoicesChanged();
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
    expect(env.last()).toMatchObject({ volume: 0, voice: US_LOCAL });
    env.fireVoicesChanged();
    expect(env.synth.speak).toHaveBeenCalledTimes(1);
  });
});

describe('createSpeaker: warm-up without an English voice', () => {
  it('speaks nothing (no lang-only blip through a Korean default voice)', () => {
    const env = fakeEnv([KO]);
    createSpeaker(env.deps).warmUp();
    expect(env.synth.speak).not.toHaveBeenCalled();
  });
});

import { describe, expect, it, vi } from 'vitest';
import {
  MAX_RECORD_MS,
  MIN_RECORD_MS,
  classifyMediaError,
  createVoiceRecorder,
  isHardFailure,
  pickMimeType,
  recordingSupported,
  type AudioHandlers,
  type AudioLike,
  type MediaRecorderLike,
  type MicPermission,
  type RecorderDeps,
  type RecorderHandlers,
  type StreamLike,
} from './recorder';

/** Fake browser: a manual clock, counted track stops, object URLs and audio calls. */
function setup(opts: { supported?: boolean; permission?: MicPermission; emptyBlob?: boolean; audioFails?: boolean } = {}) {
  let clock = 0;
  const timers = new Map<number, { at: number; cb: () => void }>();
  let timerId = 0;
  const trackStops: number[] = [];
  const streams: StreamLike[] = [];
  const pending: { resolve: (s: StreamLike) => void; reject: (e: unknown) => void }[] = [];
  const recorders: (MediaRecorderLike & { handlers: RecorderHandlers | null; active: boolean; stops: number })[] = [];
  const audios: (AudioLike & { handlers: AudioHandlers | null; src: string; plays: number; pauses: number; clears: number })[] = [];
  const created: string[] = [];
  const revoked: string[] = [];
  let urlId = 0;
  let perm: MicPermission = opts.permission ?? 'unknown';

  const makeStream = (): StreamLike => {
    const index = streams.length;
    trackStops[index] = 0;
    const track = {
      stop: () => {
        trackStops[index] = (trackStops[index] ?? 0) + 1;
      },
    };
    const s = { getTracks: () => [track] };
    streams.push(s);
    return s;
  };

  const deps: RecorderDeps = {
    supported: opts.supported ?? true,
    getUserMedia: vi.fn(
      () =>
        new Promise<StreamLike>((resolve, reject) => {
          pending.push({ resolve, reject });
        }),
    ),
    createRecorder: vi.fn(() => {
      const r = {
        mimeType: 'audio/webm',
        handlers: null as RecorderHandlers | null,
        active: false,
        stops: 0,
        isActive: () => r.active,
        start: () => {
          r.active = true;
        },
        stop: () => {
          r.stops += 1;
          if (!r.active) return;
          r.active = false;
          // the browser delivers the data, then onstop, asynchronously
          const h = r.handlers;
          queueMicrotask(() => {
            h?.data(new Blob(opts.emptyBlob ? [] : ['voice'], { type: 'audio/webm' }));
            h?.stop();
          });
        },
        setHandlers: (h: RecorderHandlers | null) => {
          r.handlers = h;
        },
      };
      recorders.push(r);
      return r;
    }),
    createObjectURL: () => {
      urlId += 1;
      const u = `blob:fake/${String(urlId)}`;
      created.push(u);
      return u;
    },
    revokeObjectURL: (u) => {
      revoked.push(u);
    },
    createAudio: () => {
      const a = {
        handlers: null as AudioHandlers | null,
        src: '',
        plays: 0,
        pauses: 0,
        clears: 0,
        setHandlers: (h: AudioHandlers | null) => {
          a.handlers = h;
        },
        setSource: (u: string) => {
          a.src = u;
        },
        play: () => {
          a.plays += 1;
          return opts.audioFails ? Promise.reject(new Error('NotSupportedError')) : Promise.resolve();
        },
        pause: () => {
          a.pauses += 1;
        },
        clearSource: () => {
          a.clears += 1;
          a.src = '';
        },
      };
      audios.push(a);
      return a;
    },
    setTimeout: (cb, ms) => {
      timerId += 1;
      timers.set(timerId, { at: clock + ms, cb });
      return timerId;
    },
    clearTimeout: (h) => {
      timers.delete(h as number);
    },
    now: () => clock,
    queryPermission: opts.permission ? () => Promise.resolve(perm) : undefined,
  };

  const advance = (ms: number) => {
    clock += ms;
    for (const [id, t] of [...timers]) {
      if (t.at <= clock) {
        timers.delete(id);
        t.cb();
      }
    }
  };
  const flush = () => new Promise<void>((r) => setTimeout(r, 0));
  const grant = async () => {
    const p = pending.shift();
    if (!p) throw new Error('no request');
    p.resolve(makeStream());
    await flush();
  };
  const deny = async (name: string) => {
    const p = pending.shift();
    if (!p) throw new Error('no request');
    p.reject(Object.assign(new Error('raw message with device name'), { name }));
    await flush();
  };

  const rec = createVoiceRecorder(deps);
  const setPermission = (p: MicPermission) => {
    perm = p;
  };
  return { rec, deps, setPermission, advance, flush, grant, deny, trackStops, recorders, audios, created, revoked, timers, pending };
}

type Env = ReturnType<typeof setup>;

/** idle → recording (permission granted) */
async function recordStart(env: Env) {
  void env.rec.start();
  expect(env.rec.snapshot().state).toBe('requesting');
  await env.grant();
  expect(env.rec.snapshot().state).toBe('recording');
}

/** recording for `ms`, then stop → recorded/playingMine */
async function recordFor(env: Env, ms = 1000) {
  await recordStart(env);
  env.advance(ms);
  env.rec.stop();
  await env.flush();
}

describe('createVoiceRecorder (ADR 0011)', () => {
  it('allowed: tap → requesting → recording → stop → tracks stopped at once → my voice plays once by itself', async () => {
    const env = setup();
    expect(env.rec.snapshot()).toEqual({ state: 'idle', failure: null });
    expect(env.deps.getUserMedia).not.toHaveBeenCalled();
    await recordStart(env);
    expect(env.trackStops[0]).toBe(0);
    env.advance(1500);
    env.rec.stop();
    expect(env.trackStops[0]).toBe(1); // microphone off before the blob arrives
    await env.flush();
    expect(env.created).toHaveLength(1);
    expect(env.rec.snapshot().state).toBe('playingMine');
    expect(env.audios[0]?.src).toBe(env.created[0]);
    expect(env.audios[0]?.plays).toBe(1);
    env.audios[0]?.handlers?.ended();
    expect(env.rec.snapshot().state).toBe('recorded');
    // replay my voice
    env.rec.playMine();
    expect(env.rec.snapshot().state).toBe('playingMine');
    expect(env.audios[0]?.plays).toBe(2);
    env.rec.pauseMine();
    expect(env.rec.snapshot().state).toBe('recorded');
    expect(env.audios).toHaveLength(1);
  });

  it('notifies subscribers on every state change and stops after unsubscribe', async () => {
    const env = setup();
    const seen: string[] = [];
    const off = env.rec.subscribe(() => seen.push(env.rec.snapshot().state));
    await recordFor(env);
    off();
    env.rec.dispose();
    expect(seen).toEqual(['requesting', 'recording', 'recorded', 'playingMine']);
  });

  it(`auto stops at ${String(MAX_RECORD_MS)}ms: still recording at 4999, stopped at 5000`, async () => {
    const env = setup();
    await recordStart(env);
    env.advance(MAX_RECORD_MS - 1);
    expect(env.rec.snapshot().state).toBe('recording');
    expect(env.trackStops[0]).toBe(0);
    env.advance(1);
    expect(env.trackStops[0]).toBe(1);
    await env.flush();
    expect(env.rec.snapshot().state).toBe('playingMine');
  });

  it(`shorter than ${String(MIN_RECORD_MS)}ms is no recording (399 → quietly idle, 400 → kept)`, async () => {
    const short = setup();
    await recordStart(short);
    short.advance(MIN_RECORD_MS - 1);
    short.rec.stop();
    await short.flush();
    expect(short.rec.snapshot()).toEqual({ state: 'idle', failure: null });
    expect(short.trackStops[0]).toBe(1);
    expect(short.created).toHaveLength(0);
    expect(short.timers.size).toBe(0);

    const enough = setup();
    await recordStart(enough);
    enough.advance(MIN_RECORD_MS);
    enough.rec.stop();
    await enough.flush();
    expect(enough.rec.snapshot().state).toBe('playingMine');
    expect(enough.created).toHaveLength(1);
  });

  it.each([
    ['NotAllowedError', 'denied'],
    ['SecurityError', 'denied'],
    ['NotFoundError', 'no_device'],
    ['OverconstrainedError', 'no_device'],
    ['NotReadableError', 'busy'],
  ] as const)('%s → unavailable (%s) for the round, never asked again', async (name, failure) => {
    const env = setup();
    void env.rec.start();
    await env.deny(name);
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure });
    void env.rec.start();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(1);
    env.rec.dispose();
    expect(env.rec.snapshot().state).toBe('unavailable');
  });

  it('classifies only by name: no raw message is kept', () => {
    expect(classifyMediaError({ name: 'NotAllowedError', message: 'Galaxy Mic' })).toBe('denied');
    expect(classifyMediaError(new TypeError('x'))).toBe('error');
    expect(classifyMediaError('boom')).toBe('error');
    expect(classifyMediaError(null)).toBe('error');
    expect(isHardFailure('error')).toBe(false);
    expect(isHardFailure('denied')).toBe(true);
  });

  it('unsupported: unavailable from the start, getUserMedia never called', () => {
    const env = setup({ supported: false });
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'unsupported' });
    void env.rec.start();
    expect(env.deps.getUserMedia).not.toHaveBeenCalled();
  });

  it('permission already denied (permissions.query): no request, straight to the fallback', async () => {
    const env = setup({ permission: 'denied' });
    await env.flush();
    void env.rec.start();
    expect(env.deps.getUserMedia).not.toHaveBeenCalled();
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'denied' });
  });

  it('recover: after a denial, allowed again → idle (asks again); still denied → stays; unsupported → never', async () => {
    const env = setup({ permission: 'prompt' });
    await env.flush();
    void env.rec.start();
    await env.deny('NotAllowedError');
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'denied' });
    env.setPermission('denied');
    await env.rec.recover();
    expect(env.rec.snapshot().state).toBe('unavailable'); // still denied
    env.setPermission('granted');
    await env.rec.recover();
    expect(env.rec.snapshot()).toEqual({ state: 'idle', failure: null });
    void env.rec.start();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(2);

    const un = setup({ supported: false });
    await un.rec.recover();
    expect(un.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'unsupported' });
  });

  it('permission "prompt" or "granted": the request goes ahead', async () => {
    const env = setup({ permission: 'prompt' });
    await env.flush();
    void env.rec.start();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(1);
  });

  it('a stream that arrives after dispose (prompt still open when the child left) is stopped at once', async () => {
    const env = setup();
    void env.rec.start();
    env.rec.dispose();
    expect(env.rec.snapshot().state).toBe('idle');
    await env.grant();
    expect(env.trackStops[0]).toBe(1);
    expect(env.deps.createRecorder).not.toHaveBeenCalled();
    expect(env.rec.snapshot().state).toBe('idle');
    expect(env.timers.size).toBe(0);
  });

  it('a late error after dispose changes nothing', async () => {
    const env = setup();
    void env.rec.start();
    env.rec.dispose();
    await env.deny('NotAllowedError');
    expect(env.rec.snapshot()).toEqual({ state: 'idle', failure: null });
  });

  it('record again: the previous URL is revoked and its audio let go before the new request', async () => {
    const env = setup();
    await recordFor(env);
    const first = env.created[0];
    void env.rec.start();
    expect(env.revoked).toEqual([first]);
    expect(env.audios[0]?.clears).toBe(1);
    await env.grant();
    env.advance(800);
    env.rec.stop();
    await env.flush();
    expect(env.created).toHaveLength(2);
    expect(env.revoked).toEqual([first]);
    env.rec.dispose();
    expect(env.revoked).toEqual([first, env.created[1]]);
    expect(env.trackStops).toEqual([1, 1]);
  });

  describe('dispose frees everything on every exit, and twice is safe', () => {
    it('while recording: recorder stopped without a blob, track stopped once, timer cleared', async () => {
      const env = setup();
      await recordStart(env);
      env.rec.dispose();
      env.rec.dispose();
      await env.flush();
      expect(env.trackStops[0]).toBe(1);
      expect(env.recorders[0]?.stops).toBe(1);
      expect(env.recorders[0]?.handlers).toBeNull();
      expect(env.created).toHaveLength(0);
      expect(env.timers.size).toBe(0);
      expect(env.rec.snapshot().state).toBe('idle');
      env.advance(MAX_RECORD_MS);
      expect(env.rec.snapshot().state).toBe('idle');
    });

    it('while my voice plays: paused, source cleared, URL revoked once', async () => {
      const env = setup();
      await recordFor(env);
      expect(env.rec.snapshot().state).toBe('playingMine');
      env.rec.dispose();
      env.rec.dispose();
      expect(env.audios[0]?.pauses).toBe(1);
      expect(env.audios[0]?.clears).toBe(1);
      expect(env.audios[0]?.handlers).toBeNull();
      expect(env.revoked).toEqual(env.created);
      expect(env.revoked).toHaveLength(1);
      expect(env.trackStops[0]).toBe(1);
      expect(env.rec.snapshot().state).toBe('idle');
    });

    it('after the recording ended (recorded): URL revoked once, track not stopped twice', async () => {
      const env = setup();
      await recordFor(env);
      env.audios[0]?.handlers?.ended();
      env.rec.dispose();
      env.rec.dispose();
      expect(env.revoked).toHaveLength(1);
      expect(env.trackStops[0]).toBe(1);
    });

    it('while asking: nothing to free yet, then idle', () => {
      const env = setup();
      void env.rec.start();
      env.rec.dispose();
      env.rec.dispose();
      expect(env.revoked).toHaveLength(0);
      expect(env.rec.snapshot().state).toBe('idle');
    });

    it('idle with nothing: no calls at all', () => {
      const env = setup();
      env.rec.dispose();
      env.rec.dispose();
      expect(env.revoked).toHaveLength(0);
      expect(env.audios).toHaveLength(0);
    });
  });

  it('empty blob: quietly idle; a second failure in a row ends the round (unavailable)', async () => {
    const env = setup({ emptyBlob: true });
    await recordFor(env);
    expect(env.rec.snapshot()).toEqual({ state: 'idle', failure: null });
    expect(env.created).toHaveLength(0);
    await recordFor(env);
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'error' });
    expect(env.trackStops).toEqual([1, 1]);
  });

  it('playback failure: URL revoked, quietly idle; twice in a row → unavailable', async () => {
    const env = setup({ audioFails: true });
    await recordFor(env);
    await env.flush();
    expect(env.rec.snapshot().state).toBe('idle');
    expect(env.revoked).toEqual([env.created[0]]);
    await recordFor(env);
    await env.flush();
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'error' });
    expect(env.revoked).toEqual(env.created);
  });

  it('a successful playback resets the failure count', async () => {
    const env = setup();
    await recordStart(env);
    env.recorders[0]?.handlers?.error();
    expect(env.rec.snapshot().state).toBe('idle');
    expect(env.trackStops[0]).toBe(1);
    await recordFor(env);
    env.audios[0]?.handlers?.ended();
    await recordStart(env);
    env.recorders[2]?.handlers?.error();
    expect(env.rec.snapshot().state).toBe('idle');
  });

  it('a recorder error while recording: tracks stopped, quietly idle', async () => {
    const env = setup();
    await recordStart(env);
    env.recorders[0]?.handlers?.error();
    expect(env.rec.snapshot()).toEqual({ state: 'idle', failure: null });
    expect(env.trackStops[0]).toBe(1);
    expect(env.timers.size).toBe(0);
  });

  it('other getUserMedia errors are soft: idle first, unavailable on the second', async () => {
    const env = setup();
    void env.rec.start();
    await env.deny('TypeError');
    expect(env.rec.snapshot().state).toBe('idle');
    void env.rec.start();
    await env.deny('TypeError');
    expect(env.rec.snapshot()).toEqual({ state: 'unavailable', failure: 'error' });
  });

  it('ignores taps that do not fit the state (double start, stop when idle, play without a recording)', async () => {
    const env = setup();
    env.rec.stop();
    env.rec.playMine();
    env.rec.pauseMine();
    void env.rec.start();
    void env.rec.start();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(1);
    await env.grant();
    void env.rec.start();
    expect(env.deps.getUserMedia).toHaveBeenCalledTimes(1);
    env.advance(600);
    env.rec.stop();
    env.rec.stop();
    expect(env.recorders[0]?.stops).toBe(1);
  });
});

describe('browser helpers', () => {
  it('pickMimeType: webm/opus, then mp4 (iOS), then the browser default', () => {
    expect(pickMimeType(() => true)).toBe('audio/webm;codecs=opus');
    expect(pickMimeType((t) => t === 'audio/mp4')).toBe('audio/mp4');
    expect(pickMimeType(() => false)).toBe('');
  });

  it('recordingSupported needs a secure context, getUserMedia and MediaRecorder', () => {
    const full = { isSecureContext: true, navigator: { mediaDevices: { getUserMedia: () => undefined } }, MediaRecorder: () => undefined };
    expect(recordingSupported(full)).toBe(true);
    expect(recordingSupported({ ...full, isSecureContext: false })).toBe(false);
    expect(recordingSupported({ ...full, navigator: {} })).toBe(false);
    expect(recordingSupported({ ...full, MediaRecorder: undefined })).toBe(false);
  });
});

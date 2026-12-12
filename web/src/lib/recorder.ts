/**
 * 따라 말하기 녹음 → 내 목소리 듣기 (ADR 0011, T98). Pure core with injected browser dependencies.
 *
 * Rules (보안 정책): the recording lives in memory only (one Blob + one object URL), is never stored or sent,
 * and every exit runs the same dispose(). Errors are only classified (no raw message, no device name, no
 * console). No SpeechRecognition, no enumerateDevices, no Web Audio decoding.
 */

/** Auto stop (ADR 0011 3절). */
export const MAX_RECORD_MS = 5000;
/** Shorter than this = no recording; quietly back to idle. */
export const MIN_RECORD_MS = 400;
/** Recording errors, empty blobs or playback failures in a row before the round falls back to "했어요" only. */
export const MAX_SOFT_FAILURES = 2;

export type RecorderState = 'idle' | 'requesting' | 'recording' | 'recorded' | 'playingMine' | 'unavailable';

/** Why the microphone path is off. Only the class is kept, never the raw error. */
export type RecorderFailure = 'unsupported' | 'denied' | 'no_device' | 'busy' | 'error';

export interface TrackLike {
  stop(): void;
}
export interface StreamLike {
  getTracks(): readonly TrackLike[];
}
export interface RecorderHandlers {
  readonly data: (chunk: Blob) => void;
  readonly stop: () => void;
  readonly error: () => void;
}
export interface MediaRecorderLike {
  readonly mimeType: string;
  /** state !== 'inactive' */
  isActive(): boolean;
  start(): void;
  stop(): void;
  /** null detaches every handler. */
  setHandlers(handlers: RecorderHandlers | null): void;
}
export interface AudioHandlers {
  readonly ended: () => void;
  readonly error: () => void;
}
export interface AudioLike {
  setHandlers(handlers: AudioHandlers | null): void;
  setSource(url: string): void;
  play(): Promise<void>;
  pause(): void;
  /** removeAttribute('src') + load(): the element lets go of the blob. */
  clearSource(): void;
}
export type MicPermission = 'granted' | 'denied' | 'prompt' | 'unknown';

export interface RecorderDeps {
  readonly supported: boolean;
  /** Audio only; the constraints are fixed inside the adapter. */
  readonly getUserMedia: () => Promise<StreamLike>;
  readonly createRecorder: (stream: StreamLike) => MediaRecorderLike;
  readonly createObjectURL: (blob: Blob) => string;
  readonly revokeObjectURL: (url: string) => void;
  /** A detached audio element (never in the DOM, no controls). */
  readonly createAudio: () => AudioLike;
  readonly setTimeout: (cb: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
  readonly now: () => number;
  /** Optional, for reference only (ADR 0011 2절): 'denied' skips the request. Never prompts. */
  readonly queryPermission?: (() => Promise<MicPermission>) | undefined;
}

export interface RecorderSnapshot {
  readonly state: RecorderState;
  /** Set once the round fell back (unavailable); null otherwise. */
  readonly failure: RecorderFailure | null;
}

export interface VoiceRecorder {
  readonly snapshot: () => RecorderSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
  /** Tap on "말해 보기"/"다시 녹음": drops any previous recording, then asks for the microphone. */
  readonly start: () => Promise<void>;
  /** Tap on stop (also the 5s auto stop). */
  readonly stop: () => void;
  readonly playMine: () => void;
  readonly pauseMine: () => void;
  /**
   * The child came back (e.g. after allowing the microphone in the browser/system settings): when the round's
   * microphone path was switched off by a failure (not by an unsupported browser), look at the permission again
   * and, unless it is still 'denied', open the path so "말해 보기" can be tried again in the same round.
   */
  readonly recover: () => Promise<void>;
  /** Frees everything (stream, recorder, audio, URL, timers). Safe to call any number of times. */
  readonly dispose: () => void;
}

/** getUserMedia / MediaRecorder errors → class (ADR 0011 7절). Only the DOMException name is read. */
export function classifyMediaError(error: unknown): RecorderFailure {
  const name = typeof error === 'object' && error !== null && 'name' in error ? error.name : null;
  switch (name) {
    case 'NotAllowedError':
    case 'SecurityError':
      return 'denied';
    case 'NotFoundError':
    case 'OverconstrainedError':
      return 'no_device';
    case 'NotReadableError':
    case 'AbortError':
      return 'busy';
    default:
      return 'error';
  }
}

/** Denied, missing or busy microphones end the round's microphone path; other errors are soft. */
export function isHardFailure(failure: RecorderFailure): boolean {
  return failure !== 'error';
}

export function createVoiceRecorder(deps: RecorderDeps): VoiceRecorder {
  let state: RecorderState = deps.supported ? 'idle' : 'unavailable';
  let failure: RecorderFailure | null = deps.supported ? null : 'unsupported';
  let snap: RecorderSnapshot = { state, failure };
  const listeners = new Set<() => void>();

  /** Bumped by start() and dispose(): a stream or event from an older generation is dropped. */
  let generation = 0;
  let permission: MicPermission = 'unknown';
  let softFailures = 0;

  let stream: StreamLike | null = null;
  let recorder: MediaRecorderLike | null = null;
  let chunks: Blob[] = [];
  let startedAt = 0;
  let stopping = false;
  let maxTimer: unknown = null;
  let url: string | null = null;
  let audio: AudioLike | null = null;

  const set = (next: RecorderState, why: RecorderFailure | null = failure) => {
    if (next === state && why === failure) return;
    state = next;
    failure = why;
    snap = { state, failure };
    for (const l of [...listeners]) l();
  };

  if (deps.supported && deps.queryPermission) {
    deps.queryPermission().then(
      (p) => {
        permission = p;
      },
      () => undefined,
    );
  }

  const clearMaxTimer = () => {
    if (maxTimer !== null) deps.clearTimeout(maxTimer);
    maxTimer = null;
  };

  const releaseStream = () => {
    const s = stream;
    stream = null;
    if (s) for (const t of s.getTracks()) t.stop();
  };

  const releaseRecorder = () => {
    const r = recorder;
    recorder = null;
    stopping = false;
    chunks = [];
    if (!r) return;
    r.setHandlers(null);
    if (r.isActive()) {
      try {
        r.stop();
      } catch {
        // already stopped: nothing to free
      }
    }
  };

  const releaseAudio = () => {
    const a = audio;
    audio = null;
    if (a) {
      a.setHandlers(null);
      a.pause();
      a.clearSource();
    }
    const u = url;
    url = null;
    if (u !== null) deps.revokeObjectURL(u);
  };

  /** Everything at once, in the ADR 0011 4절 order. Leaves the state alone. */
  const releaseAll = () => {
    clearMaxTimer();
    releaseRecorder();
    releaseStream();
    releaseAudio();
  };

  const fallBack = (why: RecorderFailure) => {
    generation += 1;
    releaseAll();
    set('unavailable', why);
  };

  /** Recording error, empty blob or playback failure: quietly idle; twice in a row ends the round's path. */
  const softFail = () => {
    softFailures += 1;
    if (softFailures >= MAX_SOFT_FAILURES) {
      fallBack('error');
      return;
    }
    generation += 1;
    releaseAll();
    set('idle', null);
  };

  const playMine = () => {
    if (state !== 'recorded' || url === null) return;
    const gen = generation;
    const a = audio ?? deps.createAudio();
    audio = a;
    a.setHandlers({
      ended: () => {
        if (gen !== generation || audio !== a) return;
        softFailures = 0;
        set('recorded');
      },
      error: () => {
        if (gen !== generation || audio !== a) return;
        softFail();
      },
    });
    a.setSource(url);
    set('playingMine');
    let played: Promise<void>;
    try {
      played = a.play();
    } catch {
      softFail();
      return;
    }
    played.catch(() => {
      if (gen !== generation || audio !== a) return;
      softFail();
    });
  };

  const finish = (gen: number, type: string) => {
    if (gen !== generation) return;
    const blob = new Blob(chunks, type ? { type } : undefined);
    clearMaxTimer();
    releaseRecorder();
    releaseStream();
    if (blob.size === 0) {
      softFail();
      return;
    }
    url = deps.createObjectURL(blob);
    set('recorded');
    playMine();
  };

  const stop = () => {
    if (state !== 'recording' || stopping || !recorder) return;
    stopping = true;
    clearMaxTimer();
    const elapsed = deps.now() - startedAt;
    if (elapsed < MIN_RECORD_MS) {
      generation += 1;
      releaseAll();
      set('idle', null);
      return;
    }
    const r = recorder;
    try {
      r.stop();
    } catch {
      softFail();
      return;
    }
    // The microphone goes off now (OS indicator), the blob arrives with onstop.
    releaseStream();
  };

  const start = async () => {
    if (state !== 'idle' && state !== 'recorded' && state !== 'playingMine') return;
    // One recording at a time: the previous one is freed first (ADR 0011 3절).
    generation += 1;
    releaseAll();
    const gen = generation;
    if (permission === 'denied') {
      fallBack('denied');
      return;
    }
    set('requesting', null);
    let got: StreamLike;
    try {
      got = await deps.getUserMedia();
    } catch (error) {
      if (gen !== generation) return;
      const why = classifyMediaError(error);
      if (isHardFailure(why)) fallBack(why);
      else softFail();
      return;
    }
    if (gen !== generation) {
      // Disposed while the permission prompt was open: drop the late stream at once (ADR 0011 4절).
      for (const t of got.getTracks()) t.stop();
      return;
    }
    stream = got;
    let r: MediaRecorderLike;
    try {
      r = deps.createRecorder(got);
    } catch {
      softFail();
      return;
    }
    recorder = r;
    chunks = [];
    r.setHandlers({
      data: (chunk) => {
        if (gen === generation && chunk.size > 0) chunks.push(chunk);
      },
      stop: () => {
        finish(gen, r.mimeType);
      },
      error: () => {
        if (gen === generation) softFail();
      },
    });
    try {
      r.start();
    } catch {
      softFail();
      return;
    }
    startedAt = deps.now();
    stopping = false;
    maxTimer = deps.setTimeout(() => {
      maxTimer = null;
      if (gen === generation) stop();
    }, MAX_RECORD_MS);
    set('recording', null);
  };

  const pauseMine = () => {
    if (state !== 'playingMine' || !audio) return;
    audio.pause();
    set('recorded');
  };

  const recover = async () => {
    if (state !== 'unavailable' || failure === null || failure === 'unsupported') return;
    let next: MicPermission = 'unknown';
    if (deps.queryPermission) {
      try {
        next = await deps.queryPermission();
      } catch {
        next = 'unknown';
      }
    }
    // Nothing else can leave 'unavailable' meanwhile (start/stop/dispose all keep it).
    permission = next;
    if (next === 'denied') return;
    softFailures = 0;
    set('idle', null);
  };

  const dispose = () => {
    generation += 1;
    releaseAll();
    if (state !== 'unavailable') set('idle', null);
  };

  return {
    snapshot: () => snap,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    start,
    stop,
    playMine,
    pauseMine,
    recover,
    dispose,
  };
}

/** MediaRecorder container, in the ADR 0011 1절 order; '' = let the browser choose. */
export function pickMimeType(isTypeSupported: (type: string) => boolean): string {
  for (const type of ['audio/webm;codecs=opus', 'audio/mp4']) {
    if (isTypeSupported(type)) return type;
  }
  return '';
}

/** Feature check (ADR 0011 1절): secure context + getUserMedia + MediaRecorder. */
export function recordingSupported(win: {
  readonly isSecureContext?: boolean;
  readonly navigator?: { readonly mediaDevices?: { readonly getUserMedia?: unknown } };
  readonly MediaRecorder?: unknown;
}): boolean {
  return (
    win.isSecureContext === true &&
    typeof win.navigator?.mediaDevices?.getUserMedia === 'function' &&
    typeof win.MediaRecorder === 'function'
  );
}

const AUDIO_CONSTRAINTS = { echoCancellation: true, noiseSuppression: true, autoGainControl: true } as const;

/** Real browser dependencies, or null outside a browser (typeof window guard, like browserSpeechDeps). */
export function browserRecorderDeps(): RecorderDeps | null {
  if (typeof window === 'undefined') return null;
  const supported = recordingSupported(window);
  const permissions = (navigator as Partial<Navigator>).permissions;
  return {
    supported,
    getUserMedia: () => navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS, video: false }),
    createRecorder: (stream) => {
      const type = typeof MediaRecorder.isTypeSupported === 'function' ? pickMimeType((t) => MediaRecorder.isTypeSupported(t)) : '';
      const r = new MediaRecorder(stream as MediaStream, type ? { mimeType: type } : undefined);
      return {
        get mimeType() {
          return r.mimeType;
        },
        isActive: () => r.state !== 'inactive',
        start: () => {
          r.start();
        },
        stop: () => {
          r.stop();
        },
        setHandlers: (h) => {
          r.ondataavailable = h ? (e) => {
            h.data(e.data);
          } : null;
          r.onstop = h ? () => {
            h.stop();
          } : null;
          r.onerror = h ? () => {
            h.error();
          } : null;
        },
      };
    },
    createObjectURL: (blob) => URL.createObjectURL(blob),
    revokeObjectURL: (u) => {
      URL.revokeObjectURL(u);
    },
    createAudio: () => {
      // Detached element: never added to the DOM, no controls (보안 정책).
      const a = new Audio();
      a.preload = 'auto';
      return {
        setHandlers: (h) => {
          a.onended = h ? () => {
            h.ended();
          } : null;
          a.onerror = h ? () => {
            h.error();
          } : null;
        },
        setSource: (u) => {
          a.src = u;
        },
        play: () => a.play(),
        pause: () => {
          a.pause();
        },
        clearSource: () => {
          a.removeAttribute('src');
          a.load();
        },
      };
    },
    setTimeout: (cb, ms) => window.setTimeout(cb, ms),
    clearTimeout: (h) => {
      window.clearTimeout(h as number);
    },
    now: () => performance.now(),
    queryPermission:
      permissions && typeof permissions.query === 'function'
        ? () =>
            permissions.query({ name: 'microphone' }).then(
              (s): MicPermission => s.state,
              (): MicPermission => 'unknown',
            )
        : undefined,
  };
}

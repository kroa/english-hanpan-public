// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { TalkScene } from '../../data/talkSchema';
import type { GradeBand } from '../../lib/grade';
import { createSeededRng } from '../../lib/random';
import type { AudioLike, MediaRecorderLike, RecorderDeps, RecorderHandlers, StreamLike } from '../../lib/recorder';
import type { TalkOutcome } from '../../lib/talk/scene';
import { SpeechContext, type SpeechContextValue } from '../../sound/speechContext';
import { FakeSound } from '../../test/FakeSound';
import { MIC_HELP_STEPS_BY_PLATFORM } from '../../lib/voiceTone';
import { TalkPlay } from './TalkPlay';

/** One turn + one practice line: enough to reach 따라 말하기 quickly. */
const SCENE: TalkScene = {
  id: 'g3-test',
  grade: 3,
  topic: 'hello',
  titleKo: '테스트',
  titleEn: 'Test',
  icon: '👋',
  order: 1,
  addedAt: '2026-11-23',
  sceneId: 'g3-test',
  start: 't1',
  turns: [
    {
      id: 't1',
      kind: 'single',
      mongle: { en: 'Hi!', ko: '안녕!' },
      answer: { id: 't1-a', line: { en: 'Hello!', ko: '안녕!' }, reply: { en: 'Yay!', ko: '야호!' }, next: 'end' },
      wrong: [{ id: 't1-w', line: { en: 'Bye!', ko: '잘 가!' } }],
    },
  ],
  practice: [{ id: 'g3-test-p1', turnId: 't1' }],
};

/** Fake microphone with counters (track stops, revoked URLs, getUserMedia calls). */
function fakeMic(initialMode: 'grant' | 'deny' = 'grant') {
  let mode = initialMode;
  let perm: 'granted' | 'denied' | 'prompt' | undefined;
  const counts = { getUserMedia: 0, trackStops: 0, revoked: 0, created: 0 };
  let handlers: RecorderHandlers | null = null;
  let active = false;
  const stream: StreamLike = {
    getTracks: () => [
      {
        stop: () => {
          counts.trackStops += 1;
        },
      },
    ],
  };
  const recorder: MediaRecorderLike = {
    mimeType: 'audio/webm',
    isActive: () => active,
    start: () => {
      active = true;
    },
    stop: () => {
      if (!active) return;
      active = false;
      const h = handlers;
      queueMicrotask(() => {
        h?.data(new Blob(['v']));
        h?.stop();
      });
    },
    setHandlers: (h) => {
      handlers = h;
    },
  };
  const audio: AudioLike = {
    setHandlers: () => undefined,
    setSource: () => undefined,
    play: () => Promise.resolve(),
    pause: () => undefined,
    clearSource: () => undefined,
  };
  let clock = 0;
  const deps: RecorderDeps = {
    supported: true,
    getUserMedia: () => {
      counts.getUserMedia += 1;
      return mode === 'grant' ? Promise.resolve(stream) : Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
    },
    createRecorder: () => recorder,
    createObjectURL: () => {
      counts.created += 1;
      return 'blob:fake';
    },
    revokeObjectURL: () => {
      counts.revoked += 1;
    },
    createAudio: () => audio,
    setTimeout: (cb, ms) => window.setTimeout(cb, ms),
    clearTimeout: (h) => {
      window.clearTimeout(h as number);
    },
    now: () => clock,
    queryPermission: () => Promise.resolve(perm ?? 'prompt'),
  };
  return {
    deps,
    counts,
    /** What the child did in the settings meanwhile. */
    setMode: (m: 'grant' | 'deny', p?: 'granted' | 'denied' | 'prompt') => {
      mode = m;
      perm = p;
    },
    tick: (ms: number) => {
      clock += ms;
    },
  };
}

function fakeSpeech(): SpeechContextValue {
  return {
    supported: true,
    readingMode: false,
    speak: vi.fn(() => Promise.resolve('spoken' as const)),
    cancel: vi.fn(),
    resetReadingMode: () => undefined,
    env: { brave: false, mobile: true },
  };
}

function renderTalk(deps: RecorderDeps | null, band: GradeBand = '3-4', practiceLines = 1) {
  const onFinish = vi.fn<(o: TalkOutcome) => void>();
  const onQuit = vi.fn();
  const speech = fakeSpeech();
  const view = render(
    <FakeSound play={vi.fn()} initialMuted={false}>
      <SpeechContext.Provider value={speech}>
        <TalkPlay scene={practiceLines > 1 ? { ...SCENE, practice: Array.from({ length: practiceLines }, (_, i) => ({ id: `g3-test-p${String(i + 1)}`, turnId: 't1' })) } : SCENE} band={band} rng={createSeededRng(1)} onFinish={onFinish} onQuit={onQuit} recorderDeps={deps} />
      </SpeechContext.Provider>
    </FakeSound>,
  );
  return { ...view, onFinish, onQuit, speech };
}

/** Intro → the one turn → 따라 말하기. */
async function toPractice() {
  fireEvent.click(screen.getByTestId('talk-start'));
  const right = await screen.findByText('Hello!');
  fireEvent.click(right);
  // a tap after 600ms skips Mongle's reply wait (conversation-screens.md 3-3)
  await new Promise((r) => setTimeout(r, 650));
  fireEvent.click(screen.getByTestId('talk-screen'));
  await waitFor(() => { expect(screen.getByTestId('practice')).toBeTruthy(); }, { timeout: 4000 });
}

async function startRecording(mic: ReturnType<typeof fakeMic>) {
  fireEvent.click(screen.getByTestId('voice-record'));
  if (screen.queryByTestId('voice-guide')) {
    expect(mic.counts.getUserMedia).toBe(0); // nothing asked before "말해 볼래요"
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
  }
  await screen.findByTestId('voice-recording');
}

afterEach(() => {
  cleanup();
});

describe('TalkPlay 따라 말하기 녹음 (ADR 0011, speak-practice-screens.md)', () => {
  it('guide first (no request before "말해 볼래요"), then recording sign + Mongle buttons off; "했어요" locked until recorded, stars as before', async () => {
    const mic = fakeMic();
    const { onFinish } = renderTalk(mic.deps);
    await toPractice();
    expect(screen.queryByTestId('voice-recording')).toBeNull();
    // "안 할래요": closes, nothing asked
    fireEvent.click(screen.getByTestId('voice-record'));
    expect(screen.getByTestId('voice-guide')).toBeTruthy();
    fireEvent.click(screen.getByTestId('voice-guide-no'));
    await waitFor(() => { expect(screen.queryByTestId('voice-guide')).toBeNull(); });
    expect(mic.counts.getUserMedia).toBe(0);

    await startRecording(mic);
    expect(mic.counts.getUserMedia).toBe(1);
    expect(screen.getByTestId('voice-live').textContent).toBe('녹음 중');
    expect(screen.getByTestId<HTMLButtonElement>('speaker-button').disabled).toBe(true);
    expect(screen.getByLabelText<HTMLButtonElement>('천천히 듣기').disabled).toBe(true);
    expect(screen.getByTestId<HTMLButtonElement>('practice-skip').disabled).toBe(false);
    // "했어요" waits for one finished recording: a tap while recording changes nothing
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('practice-done'));
    expect(mic.counts.trackStops).toBe(0);
    expect(screen.getByTestId('practice')).toBeTruthy();

    mic.tick(1000);
    fireEvent.click(screen.getByTestId('voice-stop'));
    await screen.findByTestId('voice-replay');
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(screen.getByTestId('practice-done'));
    expect(mic.counts.trackStops).toBe(1);
    await waitFor(() => { expect(onFinish).toHaveBeenCalledTimes(1); });
    expect(onFinish.mock.calls[0]?.[0].stars).toBe(3);
  });

  it('stop → my voice and "다시 녹음"; the guide does not come back; record again revokes the old one', async () => {
    const mic = fakeMic();
    renderTalk(mic.deps);
    await toPractice();
    await startRecording(mic);
    mic.tick(1000);
    fireEvent.click(screen.getByTestId('voice-stop'));
    expect(mic.counts.trackStops).toBe(1);
    await screen.findByTestId('voice-replay');
    expect(screen.getByLabelText('내 목소리 듣기')).toBeTruthy();
    expect(screen.getByTestId('voice-retry').textContent).toContain('다시 녹음');
    expect(document.querySelector('audio')).toBeNull(); // no <audio controls> in the DOM (보안 정책)
    expect(screen.getByTestId<HTMLButtonElement>('speaker-button').disabled).toBe(false);

    fireEvent.click(screen.getByTestId('voice-retry'));
    expect(screen.queryByTestId('voice-guide')).toBeNull();
    expect(mic.counts.revoked).toBe(1);
    await screen.findByTestId('voice-recording');
    expect(mic.counts.getUserMedia).toBe(2);
  });

  it('"건너뛰기" while recording frees the microphone', async () => {
    const mic = fakeMic();
    const { onFinish } = renderTalk(mic.deps);
    await toPractice();
    await startRecording(mic);
    fireEvent.click(screen.getByTestId('practice-skip'));
    expect(mic.counts.trackStops).toBe(1);
    await waitFor(() => { expect(onFinish).toHaveBeenCalledTimes(1); });
  });

  it('"나가기" (quit question) while my voice is kept: URL revoked; leaving unmounts without a second free', async () => {
    const mic = fakeMic();
    const { onQuit, unmount } = renderTalk(mic.deps);
    await toPractice();
    await startRecording(mic);
    mic.tick(800);
    fireEvent.click(screen.getByTestId('voice-stop'));
    await screen.findByTestId('voice-replay');
    fireEvent.click(screen.getByLabelText('나가기'));
    expect(mic.counts.revoked).toBe(1);
    fireEvent.click(screen.getByText('그만하기'));
    expect(onQuit).toHaveBeenCalledTimes(1);
    unmount();
    expect(mic.counts.revoked).toBe(1);
    expect(mic.counts.trackStops).toBe(1);
  });

  it('unmount while recording, and the page going hidden, stop the microphone', async () => {
    const mic = fakeMic();
    const { unmount } = renderTalk(mic.deps);
    await toPractice();
    await startRecording(mic);
    act(() => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(mic.counts.trackStops).toBe(1);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    await waitFor(() => { expect(screen.getByTestId('voice-area').getAttribute('data-state')).toBe('idle'); });
    await startRecording(mic);
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(mic.counts.trackStops).toBe(2);
    await startRecording(mic);
    unmount();
    expect(mic.counts.trackStops).toBe(3);
  });

  it('denied: one quiet line, never asked again this round, "했어요" still finishes with the same stars', async () => {
    const mic = fakeMic('deny');
    const { onFinish } = renderTalk(mic.deps);
    await toPractice();
    fireEvent.click(screen.getByTestId('voice-record'));
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
    const line = await screen.findByTestId('voice-fallback');
    expect(line.textContent).toBe('마이크 없이 소리 내어 말해 봐요');
    await waitFor(() => { expect(screen.queryByTestId('voice-record')).toBeNull(); });
    fireEvent.click(screen.getByTestId('practice-done'));
    await waitFor(() => { expect(onFinish).toHaveBeenCalledTimes(1); });
    expect(onFinish.mock.calls[0]?.[0].stars).toBe(3);
    expect(mic.counts.getUserMedia).toBe(1);
  });

  it('denied: "마이크 켜는 방법" sheet opens with the four steps, closes with the button; M4: no raw error shown', async () => {
    const mic = fakeMic('deny');
    renderTalk(mic.deps, '1-2');
    await toPractice();
    fireEvent.click(screen.getByTestId('voice-record'));
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
    await screen.findByTestId('voice-fallback');
    expect(screen.queryByTestId('mic-help')).toBeNull();
    mic.setMode('deny', 'denied');
    fireEvent.click(screen.getByTestId('voice-help'));
    const sheet = screen.getByTestId('mic-help');
    // jsdom UA is neither Android/iOS/Windows/Mac -> the generic steps
    const items = [...sheet.querySelectorAll('li')].map((li) => li.textContent);
    expect(items).toEqual(MIC_HELP_STEPS_BY_PLATFORM.other);
    expect(items).toHaveLength(4);
    expect(items[0]).toContain('사이트 설정 → 마이크 허용');
    expect(items[3]).toBe('돌아와서 다시 "말해 보기"');
    expect(sheet.textContent).not.toMatch(/NotAllowed|Error/);
    fireEvent.click(screen.getByTestId('mic-help-close'));
    await waitFor(() => { expect(screen.queryByTestId('mic-help')).toBeNull(); });
    // still denied: "했어요" stays open, no record button
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBeNull();
    await waitFor(() => { expect(screen.queryByTestId('voice-record')).toBeNull(); });
  });

  it('allowed in the settings and back (visible): the record button returns in the same round and asks again', async () => {
    const mic = fakeMic('deny');
    renderTalk(mic.deps);
    await toPractice();
    fireEvent.click(screen.getByTestId('voice-record'));
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
    await screen.findByTestId('voice-fallback');
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBeNull();
    // still denied in the browser: coming back changes nothing
    mic.setMode('deny', 'denied');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await new Promise((r) => setTimeout(r, 300));
    expect(screen.queryByTestId('voice-record')).toBeNull();
    expect(screen.getByTestId('voice-fallback')).toBeTruthy();
    // allowed
    mic.setMode('grant', 'granted');
    act(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await screen.findByTestId('voice-record');
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('voice-record'));
    await screen.findByTestId('voice-recording'); // no guide again: it was seen
    expect(mic.counts.getUserMedia).toBe(2);
  });

  it('closing the help sheet re-checks too (no visibilitychange needed)', async () => {
    const mic = fakeMic('deny');
    renderTalk(mic.deps);
    await toPractice();
    fireEvent.click(screen.getByTestId('voice-record'));
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
    await screen.findByTestId('voice-fallback');
    fireEvent.click(screen.getByTestId('voice-help'));
    mic.setMode('grant', 'granted');
    fireEvent.click(screen.getByTestId('mic-help-close'));
    await screen.findByTestId('voice-record');
  });

  it('unsupported: no record button and no area at all; "했어요" finishes with the same stars', async () => {
    const { onFinish } = renderTalk(null);
    await toPractice();
    expect(screen.queryByTestId('voice-area')).toBeNull();
    fireEvent.click(screen.getByTestId('practice-done'));
    await waitFor(() => { expect(onFinish).toHaveBeenCalledTimes(1); });
    expect(onFinish.mock.calls[0]?.[0].stars).toBe(3);
  });

  it('1~2학년: no extra line in the guide, "말해 봐요!", one-line recording sign', async () => {
    const mic = fakeMic();
    renderTalk(mic.deps, '1-2');
    await toPractice();
    expect(screen.getByTestId('voice-record').textContent).toBe('말해 봐요!');
    fireEvent.click(screen.getByTestId('voice-record'));
    expect(screen.getByTestId('voice-guide').textContent).not.toContain('조용한');
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
    const panel = await screen.findByTestId('voice-recording');
    expect(panel.textContent).toBe('녹음 중!');
  });

  it('"했어요" is locked before recording: a tap stays on the line, hops the record button, shows the grade note', async () => {
    const mic = fakeMic();
    renderTalk(mic.deps, '3-4');
    await toPractice();
    const done = screen.getByTestId('practice-done');
    expect(done.getAttribute('aria-disabled')).toBe('true');
    expect((done as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId('practice-lock-note')).toBeNull();
    fireEvent.click(done);
    expect(screen.getByTestId('practice-lock-note').textContent).toBe('먼저 말해 보기를 눌러요');
    expect(screen.getByTestId('voice-record').hasAttribute('data-nudge')).toBe(true);
    expect(screen.getByTestId('practice').getAttribute('data-index')).toBe('0');
    expect(mic.counts.getUserMedia).toBe(0);
  });

  it('lock wording per grade: 5~6 "먼저 녹음해 보세요", 1~2 no words (the mic hops)', async () => {
    const mic = fakeMic();
    const view = renderTalk(mic.deps, '5-6');
    await toPractice();
    fireEvent.click(screen.getByTestId('practice-done'));
    expect(screen.getByTestId('practice-lock-note').textContent).toBe('먼저 녹음해 보세요');
    view.unmount();
    cleanup();
    renderTalk(fakeMic().deps, '1-2');
    await toPractice();
    fireEvent.click(screen.getByTestId('practice-done'));
    expect(screen.queryByTestId('practice-lock-note')).toBeNull();
    expect(screen.getByTestId('voice-record').hasAttribute('data-nudge')).toBe(true);
    expect(screen.getByTestId('practice')).toBeTruthy();
  });

  it('after one finished recording "했어요" works (also after "다시 녹음" starts: still unlocked on this line)', async () => {
    const mic = fakeMic();
    const { onFinish } = renderTalk(mic.deps);
    await toPractice();
    await startRecording(mic);
    mic.tick(1000);
    fireEvent.click(screen.getByTestId('voice-stop'));
    await screen.findByTestId('voice-replay');
    fireEvent.click(screen.getByTestId('voice-retry'));
    await screen.findByTestId('voice-recording');
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBeNull();
    fireEvent.click(screen.getByTestId('practice-done'));
    await waitFor(() => { expect(onFinish).toHaveBeenCalledTimes(1); });
  });

  it('the next line locks again', async () => {
    const mic = fakeMic();
    renderTalk(mic.deps, '3-4', 2);
    await toPractice();
    await startRecording(mic);
    mic.tick(1000);
    fireEvent.click(screen.getByTestId('voice-stop'));
    await screen.findByTestId('voice-replay');
    fireEvent.click(screen.getByTestId('practice-done'));
    await waitFor(() => { expect(screen.getByTestId('practice').getAttribute('data-index')).toBe('1'); });
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('practice-done'));
    expect(screen.getByTestId('practice').getAttribute('data-index')).toBe('1');
    // "건너뛰기" is always open
    fireEvent.click(screen.getByTestId('practice-skip'));
  });

  it('denied microphone: "했어요" is open at once (old flow)', async () => {
    const mic = fakeMic('deny');
    renderTalk(mic.deps);
    await toPractice();
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(screen.getByTestId('voice-record'));
    fireEvent.click(screen.getByTestId('voice-guide-yes'));
    await screen.findByTestId('voice-fallback');
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBeNull();
  });

  it('unsupported microphone: "했어요" is open at once', async () => {
    renderTalk(null);
    await toPractice();
    expect(screen.getByTestId('practice-done').getAttribute('aria-disabled')).toBeNull();
  });
});

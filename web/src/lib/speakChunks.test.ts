import { describe, expect, it, vi } from 'vitest';
import { CHUNK_GAP_MS, speakWordsInOrder } from './speakChunks';
import type { SpeakResult, Speaker, SpeechRate } from './speech';

/** A fake Speaker: each speak() waits until the test settles it (or until cancel, which resolves 'interrupted'). */
function fakeSpeaker() {
  const calls: { text: string; rate: SpeechRate | undefined }[] = [];
  let pending: ((r: SpeakResult) => void) | null = null;
  const cancel = vi.fn(() => {
    const p = pending;
    pending = null;
    p?.('interrupted');
  });
  const speaker: Speaker = {
    supported: true,
    speak: vi.fn((text: string, rate?: SpeechRate) => {
      calls.push({ text, rate });
      return new Promise<SpeakResult>((resolve) => {
        pending = resolve;
      });
    }),
    cancel,
    warmUp: () => undefined,
  };
  const settle = async (r: SpeakResult) => {
    const p = pending;
    pending = null;
    p?.(r);
    await flush();
  };
  return { speaker, calls, settle, cancel };
}

/** Fake timers handed to the helper. */
function fakeTimers() {
  const timers = new Map<number, { cb: () => void; ms: number }>();
  let next = 1;
  return {
    deps: {
      gapMs: CHUNK_GAP_MS,
      setTimeout: (cb: () => void, ms: number) => {
        const id = next;
        next += 1;
        timers.set(id, { cb, ms });
        return id;
      },
      clearTimeout: (h: unknown) => {
        timers.delete(h as number);
      },
    },
    timers,
    async fire() {
      const [id, t] = [...timers.entries()][0] ?? [];
      if (id === undefined || !t) throw new Error('no timer');
      timers.delete(id);
      t.cb();
      await flush();
    },
  };
}

const flush = async () => {
  for (let i = 0; i < 5; i += 1) await Promise.resolve();
};

describe('speakWordsInOrder (끊어 듣기)', () => {
  it('speaks every word in order with the given rate and a gap between words', async () => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['The', 'dog', 'ran'], 'slower', t.deps);
    await flush();
    expect(s.calls.map((c) => c.text)).toEqual(['The']);
    await s.settle('spoken');
    // the next word waits for the gap
    expect(s.calls).toHaveLength(1);
    expect([...t.timers.values()][0]?.ms).toBe(CHUNK_GAP_MS);
    await t.fire();
    expect(s.calls.map((c) => c.text)).toEqual(['The', 'dog']);
    await s.settle('spoken');
    await t.fire();
    await s.settle('spoken');
    expect(s.calls.map((c) => c.text)).toEqual(['The', 'dog', 'ran']);
    expect(s.calls.every((c) => c.rate === 'slower')).toBe(true);
    await expect(run.done).resolves.toBe('spoken');
  });

  it('cancel in the middle of a word stops the run and cancels the speaker', async () => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', t.deps);
    await flush();
    run.cancel();
    await expect(run.done).resolves.toBe('interrupted');
    expect(s.cancel).toHaveBeenCalledTimes(1);
    expect(s.calls).toHaveLength(1);
  });

  it('cancel during the gap clears the timer and no further word is spoken', async () => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', t.deps);
    await flush();
    await s.settle('spoken');
    expect(t.timers.size).toBe(1);
    run.cancel();
    run.cancel(); // a second cancel does nothing more
    await expect(run.done).resolves.toBe('interrupted');
    expect(t.timers.size).toBe(0);
    expect(s.calls).toHaveLength(1);
    expect(s.cancel).toHaveBeenCalledTimes(1);
  });

  it("an 'interrupted' word (another play cut in) stops the run at once", async () => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', t.deps);
    await flush();
    await s.settle('interrupted');
    await expect(run.done).resolves.toBe('interrupted');
    expect(t.timers.size).toBe(0);
    expect(s.calls).toHaveLength(1);
  });

  it.each(['no_voice', 'blocked', 'unsupported', 'error'] as const)("'%s' (reading-mode result) stops the run and is returned", async (result) => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', t.deps);
    await flush();
    await s.settle('spoken');
    await t.fire();
    await s.settle(result);
    await expect(run.done).resolves.toBe(result);
    expect(s.calls).toHaveLength(2);
    expect(t.timers.size).toBe(0);
  });

  it("'timeout' goes on to the next word (it may have been heard)", async () => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['I', 'like'], 'slow', t.deps);
    await flush();
    await s.settle('timeout');
    await t.fire();
    expect(s.calls).toHaveLength(2);
    await s.settle('spoken');
    await expect(run.done).resolves.toBe('spoken');
  });

  it("every word timing out resolves 'timeout'; a throwing speaker resolves 'error'; no words resolves 'spoken'", async () => {
    const s = fakeSpeaker();
    const t = fakeTimers();
    const run = speakWordsInOrder(s.speaker, ['Hi'], 'slow', t.deps);
    await flush();
    await s.settle('timeout');
    await expect(run.done).resolves.toBe('timeout');

    const broken: Speaker = { supported: true, speak: () => Promise.reject(new Error('x')), cancel: () => undefined, warmUp: () => undefined };
    await expect(speakWordsInOrder(broken, ['a'], 'slow', t.deps).done).resolves.toBe('error');
    await expect(speakWordsInOrder(s.speaker, [], 'slow', t.deps).done).resolves.toBe('spoken');
  });

  describe('onWordStart (ADR 0018 6절)', () => {
    it('is called with each index in order, right before the word is spoken', async () => {
      const s = fakeSpeaker();
      const t = fakeTimers();
      const started: number[] = [];
      const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', {
        ...t.deps,
        onWordStart: (i) => {
          started.push(i);
          expect(s.calls).toHaveLength(i); // the word has not been spoken yet
        },
      });
      await flush();
      expect(started).toEqual([0]);
      await s.settle('spoken');
      await t.fire();
      await s.settle('spoken');
      await t.fire();
      await s.settle('spoken');
      await expect(run.done).resolves.toBe('spoken');
      expect(started).toEqual([0, 1, 2]);
    });

    it('is not called after a cancel (during the gap)', async () => {
      const s = fakeSpeaker();
      const t = fakeTimers();
      const started: number[] = [];
      const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', { ...t.deps, onWordStart: (i) => started.push(i) });
      await flush();
      await s.settle('spoken');
      run.cancel();
      await run.done;
      expect(started).toEqual([0]);
    });

    it.each(['interrupted', 'no_voice'] as const)("is not called after '%s'", async (result) => {
      const s = fakeSpeaker();
      const t = fakeTimers();
      const started: number[] = [];
      const run = speakWordsInOrder(s.speaker, ['I', 'like', 'cats'], 'slow', { ...t.deps, onWordStart: (i) => started.push(i) });
      await flush();
      await s.settle(result);
      await run.done;
      expect(t.timers.size).toBe(0);
      expect(started).toEqual([0]);
    });
  });
});

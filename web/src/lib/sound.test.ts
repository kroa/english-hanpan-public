import { describe, expect, it, vi } from 'vitest';
import {
  SOUND_RECIPES,
  createSoundPlayer,
  recipeDuration,
  scheduleTones,
  type AudioContextLike,
  type SoundKind,
} from './sound';

const KINDS: SoundKind[] = ['tap', 'correct', 'retry', 'celebrate', 'streak', 'sticker'];

function fakeContext(state = 'running') {
  const param = () => ({
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
  });
  const oscillators: { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    currentTime: 10,
    destination: {},
    state,
    resume: vi.fn(() => Promise.resolve()),
    createOscillator: vi.fn(() => {
      const osc = { type: 'sine' as OscillatorType, frequency: param(), connect: vi.fn(), start: vi.fn(), stop: vi.fn() };
      oscillators.push(osc);
      return osc;
    }),
    createGain: vi.fn(() => ({ gain: param(), connect: vi.fn() })),
  };
  return { ctx: ctx as AudioContextLike, raw: ctx, oscillators };
}

describe('sound recipes', () => {
  it.each(KINDS)('%s is short and gentle', (kind) => {
    const tones = SOUND_RECIPES[kind];
    expect(tones.length).toBeGreaterThan(0);
    expect(recipeDuration(tones)).toBeLessThanOrEqual(0.6);
    for (const t of tones) {
      expect(t.gain).toBeGreaterThan(0);
      expect(t.gain).toBeLessThanOrEqual(0.2);
      expect(['sine', 'triangle']).toContain(t.type);
    }
  });

  it('streak is two rising notes that fit in 120ms', () => {
    const tones = SOUND_RECIPES.streak;
    expect(tones).toHaveLength(2);
    expect(recipeDuration(tones)).toBeCloseTo(0.12, 5);
    expect((tones[1]?.freq ?? 0) > (tones[0]?.freq ?? 0)).toBe(true);
  });

  it('sticker is three rising notes C-E-G that end by 300ms', () => {
    const tones = SOUND_RECIPES.sticker;
    expect(tones).toHaveLength(3);
    expect(recipeDuration(tones)).toBeCloseTo(0.3, 5);
    const freqs = tones.map((t) => t.freq);
    expect(freqs).toEqual([...freqs].sort((a, b) => a - b));
    // C6-E6-G6: a major triad (ratios 4:5:6)
    expect((freqs[1] ?? 0) / (freqs[0] ?? 1)).toBeCloseTo(1.26, 1);
    expect((freqs[2] ?? 0) / (freqs[0] ?? 1)).toBeCloseTo(1.5, 1);
  });

  it('retry never sounds like a punishing buzzer: soft, not low, rising', () => {
    const tones = SOUND_RECIPES.retry;
    for (const t of tones) {
      expect(t.type).toBe('sine');
      expect(t.freq).toBeGreaterThanOrEqual(300);
    }
    const first = tones[0];
    const last = tones[tones.length - 1];
    expect(first && last && last.freq >= first.freq).toBe(true);
  });

  it('recipeDuration covers the latest ending tone', () => {
    expect(recipeDuration([])).toBe(0);
    expect(
      recipeDuration([
        { freq: 1, start: 0, duration: 0.5, gain: 0.1, type: 'sine' },
        { freq: 1, start: 0.2, duration: 0.1, gain: 0.1, type: 'sine' },
      ]),
    ).toBeCloseTo(0.5);
  });
});

describe('scheduleTones', () => {
  it('starts and stops one oscillator per tone relative to currentTime', () => {
    const { ctx, oscillators } = fakeContext();
    expect(scheduleTones(ctx, SOUND_RECIPES.correct)).toBe(2);
    expect(oscillators).toHaveLength(2);
    expect(oscillators[0]?.start).toHaveBeenCalledWith(10);
    expect(oscillators[1]?.start).toHaveBeenCalledWith(10.09);
    const stopAt = oscillators[1]?.stop.mock.calls[0]?.[0] as number;
    expect(stopAt).toBeCloseTo(10 + 0.09 + 0.18 + 0.02);
  });
});

describe('createSoundPlayer', () => {
  it('does nothing and creates no AudioContext while muted', () => {
    const factory = vi.fn(() => fakeContext().ctx);
    const player = createSoundPlayer(factory);
    expect(player.play('celebrate', true)).toBe(false);
    expect(factory).not.toHaveBeenCalled();
  });

  it('creates the context once and reuses it', () => {
    const { ctx, oscillators } = fakeContext();
    const factory = vi.fn(() => ctx);
    const player = createSoundPlayer(factory);
    expect(player.play('tap', false)).toBe(true);
    expect(player.play('tap', false)).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(oscillators).toHaveLength(2);
  });

  it('muting after unmuted plays stops further sound', () => {
    const { ctx, oscillators } = fakeContext();
    const player = createSoundPlayer(() => ctx);
    player.play('tap', false);
    player.play('correct', true);
    expect(oscillators).toHaveLength(1);
  });

  it('resumes a suspended context', () => {
    const { ctx, raw } = fakeContext('suspended');
    createSoundPlayer(() => ctx).play('tap', false);
    expect(raw.resume).toHaveBeenCalledTimes(1);
  });

  it('returns false when Web Audio is unavailable', () => {
    expect(createSoundPlayer(() => null).play('tap', false)).toBe(false);
  });

  it('resumes an iOS "interrupted" context too, but never a running or closed one', () => {
    for (const [state, calls] of [
      ['interrupted', 1],
      ['running', 0],
      ['closed', 0],
    ] as const) {
      const { ctx, raw } = fakeContext(state);
      createSoundPlayer(() => ctx).play('tap', false);
      expect(raw.resume, state).toHaveBeenCalledTimes(calls);
    }
  });
});

describe('createSoundPlayer.unlock (first tap wakes Web Audio)', () => {
  it('creates and resumes the context inside the tap without playing anything', () => {
    const { ctx, raw, oscillators } = fakeContext('suspended');
    const factory = vi.fn(() => ctx);
    const player = createSoundPlayer(factory);
    expect(player.unlock(false)).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(raw.resume).toHaveBeenCalledTimes(1);
    expect(oscillators).toHaveLength(0);
  });

  it('later plays reuse the unlocked context', () => {
    const { ctx } = fakeContext();
    const factory = vi.fn(() => ctx);
    const player = createSoundPlayer(factory);
    player.unlock(false);
    expect(player.play('correct', false)).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('muted: creates no context', () => {
    const factory = vi.fn(() => fakeContext().ctx);
    expect(createSoundPlayer(factory).unlock(true)).toBe(false);
    expect(factory).not.toHaveBeenCalled();
  });

  it('no Web Audio: false, never throws', () => {
    expect(createSoundPlayer(() => null).unlock(false)).toBe(false);
  });
});

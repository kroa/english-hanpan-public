// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Word } from '../../../data/schema';
import type { ListenOutcome, ListenQuestion } from '../../../lib/game/listen';
import type { BrowserEnv, SpeakResult, Speaker } from '../../../lib/speech';

const PHONE: BrowserEnv = { brave: false, mobile: true };
import { SpeechProvider } from '../../../sound/SpeechProvider';
import { renderWithSound } from '../../../test/sound';
import { ListenScreen } from './ListenScreen';
import { NOTICE_MS, NOTICE_WITH_HINT_MS, noticeMs } from './notice';

const word = (id: string, emoji: string): Word => ({
  id,
  word: id,
  meaningKo: `뜻${id}`,
  pos: 'noun',
  difficulty: 1,
  emoji,
  pictureOk: true,
  dictationOk: true,
  packId: 'g3-school',
  grade: 3,
  topic: 'food',
});
const A = word('apple', '🍎');
const B = word('banana', '🍌');
const C = word('grape', '🍇');
const D = word('milk', '🥛');
const QUESTIONS: ListenQuestion[] = [
  { answer: A, choices: [B, A, C, D] },
  { answer: C, choices: [C, D, A, B] },
];

function setup(result: SpeakResult = 'spoken', opts: { canStart?: boolean; env?: BrowserEnv } = {}) {
  const speak = vi.fn<Speaker['speak']>(() => Promise.resolve(result));
  const speaker: Speaker = { supported: result !== 'unsupported', speak, cancel: vi.fn(), warmUp: vi.fn() };
  const onFinish = vi.fn<(o: ListenOutcome) => void>();
  const onQuit = vi.fn();
  const onLimit = vi.fn();
  const utils = renderWithSound(
    <SpeechProvider speaker={speaker} browserEnv={opts.env ?? PHONE}>
      <ListenScreen
        questions={QUESTIONS}
        band="3-4"
        grade={3}
        canStart={() => opts.canStart ?? true}
        onLimit={onLimit}
        onFinish={onFinish}
        onQuit={onQuit}
      />
    </SpeechProvider>,
    { muted: true },
  );
  return { ...utils, speak, onFinish, onQuit, onLimit, unlock: utils.unlock };
}

const cards = () => screen.getAllByTestId('choice');
/** Hints keep product names together with no-break spaces; compare the visible words. */
const plain = (t: string | null) => (t ?? '').replace(/\u00a0/g, ' ');
const card = (emoji: string) => {
  const found = cards().find((c) => c.textContent.includes(emoji));
  if (!found) throw new Error(emoji);
  return found;
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: true, // reduced motion: no flights, deterministic
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

/** The bubble on screen now: while one bubble exits (AnimatePresence) the next can already be mounted. */
const currentBubble = (): HTMLElement => {
  const all = screen.getAllByTestId('listen-bubble');
  return all[all.length - 1] as HTMLElement;
};

describe('ListenScreen', () => {
  it('the start tap speaks the first word once, even while effect sounds are muted', () => {
    const { speak } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    expect(speak).toHaveBeenCalledTimes(1);
    expect(speak).toHaveBeenCalledWith('apple', 'normal');
    expect(cards().map((c) => c.getAttribute('aria-label'))).toEqual(['그림 1', '그림 2', '그림 3', '그림 4']);
    for (const c of cards()) expect(c.getAttribute('aria-label')).not.toContain('apple');
    fireEvent.click(screen.getByTestId('speaker-button'));
    fireEvent.click(screen.getByRole('button', { name: '천천히 듣기' }));
    expect(speak.mock.calls.map((c) => c[1])).toEqual(['normal', 'normal', 'slow']);
  });

  it('the start tap wakes Web Audio inside the tap, before speaking', () => {
    const { unlock, speak } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    expect(unlock).toHaveBeenCalledTimes(1);
    expect(unlock.mock.invocationCallOrder[0]).toBeLessThan(speak.mock.invocationCallOrder[0] ?? 0);
  });

  it('does not start when the daily limit is reached', () => {
    const { onLimit, speak } = setup('spoken', { canStart: false });
    fireEvent.click(screen.getByTestId('start-round'));
    expect(onLimit).toHaveBeenCalledTimes(1);
    expect(speak).not.toHaveBeenCalled();
  });

  it('wrong → retry bubble and dimmed card; right → next question; finish reports once', async () => {
    const { onFinish, play } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    fireEvent.click(card('🍌'));
    expect(card('🍌').dataset.state).toBe('wrong');
    expect(currentBubble().textContent).toBe('다시 해보자!');
    expect(play).toHaveBeenCalledWith('retry');
    fireEvent.click(card('🍎'));
    expect(card('🍎').dataset.state).toBe('correct');
    expect(play).toHaveBeenCalledWith('correct');
    // meaning shown after a right answer (3~4학년)
    expect(screen.getByTestId('word-slot').textContent).toContain('뜻apple');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1400);
    });
    expect(card('🍇').dataset.state).toBe('idle');
    fireEvent.click(card('🍇'));
    // tapping the screen after 600ms skips the wait, and only one finish is reported
    await act(async () => {
      await vi.advanceTimersByTimeAsync(700);
    });
    fireEvent.click(screen.getByTestId('listen-screen'));
    fireEvent.click(screen.getByTestId('listen-screen'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2000);
    });
    expect(onFinish).toHaveBeenCalledTimes(1);
    expect(onFinish.mock.calls[0]?.[0]).toMatchObject({ total: 2, correct: 1, stars: 2, reviewWordIds: ['apple'] });
  });

  it('two wrong taps reveal the answer with a hint and speak it slowly', async () => {
    const { speak } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    fireEvent.click(card('🍌'));
    fireEvent.click(card('🍇'));
    expect(card('🍎').dataset.state).toBe('reveal');
    expect(screen.getByTestId('choice-hint')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(450);
    });
    expect(speak).toHaveBeenLastCalledWith('apple', 'slow');
    expect(currentBubble().textContent).toBe('이거야!');
  });

  it('reading mode: no speech shows the word and the notice once', async () => {
    setup('unsupported');
    fireEvent.click(screen.getByTestId('start-round'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByTestId('listen-screen').dataset.reading).toBe('true');
    expect(screen.getByTestId('word-slot').textContent).toBe('apple');
    expect(plain(currentBubble().textContent)).toBe(
      '소리가 안 나요. 글자를 보고 골라요Chrome이나 삼성 인터넷에서 열면 소리가 나요',
    );
    expect(plain(screen.getByTestId('listen-bubble-hint').textContent)).toBe('Chrome이나 삼성 인터넷에서 열면 소리가 나요');
    // a second failure does not repeat the notice
    fireEvent.click(screen.getByTestId('speaker-button'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getAllByTestId('listen-bubble')).toHaveLength(1);
  });

  it.each([
    ['blocked', 'Chrome이나 삼성 인터넷에서 열면 소리가 나요'],
    ['no_voice', '설정 > 텍스트 음성 변환에 영어를 설치하면 소리가 나요'],
    ['error', '설정 > 텍스트 음성 변환에 영어를 설치하면 소리가 나요'],
  ] as const)('reading mode after %s: word shown, notice hint "%s"', async (result, hint) => {
    setup(result);
    fireEvent.click(screen.getByTestId('start-round'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByTestId('listen-screen').dataset.reading).toBe('true');
    expect(screen.getByTestId('word-slot').textContent).toBe('apple');
    expect(plain(screen.getByTestId('listen-bubble-hint').textContent)).toBe(hint);
  });

  it('notice time: 7s with a how-to-fix hint, 3s without', () => {
    expect(NOTICE_WITH_HINT_MS).toBe(7000);
    expect(NOTICE_MS).toBe(3000);
    expect(noticeMs('Chrome이나 삼성 인터넷에서 열면 소리가 나요')).toBe(7000);
    expect(noticeMs(undefined)).toBe(3000);
    expect(noticeMs('')).toBe(3000);
  });

  const startReading = async (result: SpeakResult) => {
    setup(result);
    fireEvent.click(screen.getByTestId('start-round'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
  };
  /** The 0.16s exit fade runs on real animation frames. */
  const bubbleGone = async () => {
    await waitFor(() => {
      expect(screen.queryByTestId('listen-bubble')).toBeNull();
    });
    return true;
  };

  it('the notice with a hint stays 7s (still there at 6.9s), then fades out', async () => {
    await startReading('blocked');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(NOTICE_WITH_HINT_MS - 110);
    });
    expect(screen.getByTestId('listen-bubble-hint')).toBeTruthy();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(110);
    });
    expect(await bubbleGone()).toBe(true);
  });

  it('tapping the notice closes it at once; it is a real button (Enter / Space)', async () => {
    await startReading('no_voice');
    const bubble = screen.getByTestId('listen-bubble');
    expect(bubble.tagName).toBe('BUTTON');
    expect(bubble.getAttribute('type')).toBe('button');
    fireEvent.click(bubble);
    expect(await bubbleGone()).toBe(true);
  });

  it('retry and reveal bubbles are not buttons', () => {
    setup();
    fireEvent.click(screen.getByTestId('start-round'));
    fireEvent.click(card('🍌'));
    expect(screen.getByTestId('listen-bubble').tagName).toBe('P');
  });

  it.each([
    [{ brave: true, mobile: false }, 'no_voice', 'Chrome이나 Edge에서 열면 소리가 나요'],
    [{ brave: false, mobile: false }, 'blocked', 'Chrome이나 Edge에서 열면 소리가 나요'],
    [{ brave: true, mobile: true }, 'no_voice', 'Chrome이나 삼성 인터넷에서 열면 소리가 나요'],
  ] as const)('notice hint by browser env %o after %s: "%s"', async (env, result, hint) => {
    setup(result, { env });
    fireEvent.click(screen.getByTestId('start-round'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(plain(screen.getByTestId('listen-bubble-hint').textContent)).toBe(hint);
  });

  it('timeout (engine started, no end) keeps listening mode and shows no notice', async () => {
    setup('timeout');
    fireEvent.click(screen.getByTestId('start-round'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.getByTestId('listen-screen').dataset.reading).not.toBe('true');
    expect(screen.queryByTestId('listen-bubble')).toBeNull();
  });

  it('quit: stay keeps the round, leave calls onQuit without finishing', () => {
    const { onQuit, onFinish } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    fireEvent.click(screen.getByRole('button', { name: '나가기' }));
    expect(screen.getByRole('dialog', { name: '그만할까요?' })).toBeTruthy();
    expect(screen.getByText('지금 나가면 이 판은 저장되지 않아요')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '계속하기' }));
    fireEvent.click(screen.getByRole('button', { name: '나가기' }));
    fireEvent.click(screen.getByRole('button', { name: '그만하기' }));
    expect(onQuit).toHaveBeenCalledTimes(1);
    expect(onFinish).not.toHaveBeenCalled();
  });
});

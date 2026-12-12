// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DictationSentence } from '../../../data/dictationSchema';
import type { InkQuestion } from '../../../lib/game/dictationInk';
import type { RoundOutcome } from '../../../lib/game/round';
import type { Grade, GradeBand } from '../../../lib/grade';
import type { BrowserEnv, SpeakResult, Speaker } from '../../../lib/speech';
import { SpeechProvider } from '../../../sound/SpeechProvider';
import { renderWithSound } from '../../../test/sound';
import { DictationScreen } from './DictationScreen';

const PHONE: BrowserEnv = { brave: false, mobile: true };
const sentence = (id: string, words: string[], grade: Grade, spell = 0): DictationSentence => ({
  id,
  words,
  end: '.',
  ko: `뜻${id}`,
  emoji: '🐱',
  spell: { index: spell },
  source: 'original',
  addedAt: '2026-12-06',
  grade,
});
const S1 = sentence('s1-001', ['I', 'like', 'cats'], 1, 2);
const S2 = sentence('s1-002', ['I', 'see', 'a', 'dog'], 1, 3);

function fakeContext() {
  return {
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    strokeStyle: '',
    fillStyle: '',
    clearRect: () => undefined,
    beginPath: () => undefined,
    moveTo: () => undefined,
    lineTo: () => undefined,
    quadraticCurveTo: () => undefined,
    arc: () => undefined,
    stroke: () => undefined,
    fill: () => undefined,
  };
}

function setup(
  opts: {
    result?: SpeakResult;
    questions?: InkQuestion[];
    grade?: Grade;
    band?: GradeBand;
    supported?: boolean;
    keyboardFirst?: boolean;
    onModeChange?: (mode: 'keyboard' | null) => void;
  } = {},
) {
  const result = opts.result ?? 'spoken';
  const speak = vi.fn<Speaker['speak']>(() => Promise.resolve(result));
  const speaker: Speaker = { supported: opts.supported ?? true, speak, cancel: vi.fn(), warmUp: vi.fn() };
  const onFinish = vi.fn<(o: RoundOutcome) => void>();
  const onQuit = vi.fn();
  const onOpenSpelling = vi.fn();
  const questions = opts.questions ?? [
    { sentence: S1, review: false },
    { sentence: S2, review: false },
  ];
  const utils = renderWithSound(
    <SpeechProvider speaker={speaker} browserEnv={PHONE}>
      <DictationScreen
        questions={questions}
        band={opts.band ?? '1-2'}
        grade={opts.grade ?? 1}
        canStart={() => true}
        onLimit={vi.fn()}
        onFinish={onFinish}
        onQuit={onQuit}
        onOpenSpelling={onOpenSpelling}
        keyboardFirst={opts.keyboardFirst ?? false}
        {...(opts.onModeChange ? { onModeChange: opts.onModeChange } : {})}
      />
    </SpeechProvider>,
    { muted: true },
  );
  return { ...utils, speak, onFinish, onQuit, onOpenSpelling };
}

const phase = () => screen.getByTestId('dictation-screen').getAttribute('data-phase');
const bubble = () => {
  const all = screen.getAllByTestId('dictation-bubble');
  return all[all.length - 1]?.textContent ?? '';
};

/** Draws `n` horizontal strokes of 100px (200 virtual units each on the 500px fake canvas). */
function write(n: number) {
  const canvas = screen.getByTestId('notebook-canvas');
  for (let i = 0; i < n; i += 1) {
    const y = 20 + i * 30;
    fireEvent.pointerDown(canvas, { pointerId: i + 1, pointerType: 'touch', clientX: 10, clientY: y });
    fireEvent.pointerMove(canvas, { pointerId: i + 1, pointerType: 'touch', clientX: 60, clientY: y });
    fireEvent.pointerMove(canvas, { pointerId: i + 1, pointerType: 'touch', clientX: 110, clientY: y });
    fireEvent.pointerUp(canvas, { pointerId: i + 1, pointerType: 'touch', clientX: 110, clientY: y });
  }
}

const flush = async (ms = 0) => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['setTimeout', 'clearTimeout'] });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fakeContext() as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(
    () => ({ left: 0, top: 0, width: 500, height: 300, right: 500, bottom: 300, x: 0, y: 0, toJSON: () => ({}) }),
  );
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

describe('DictationScreen (dictation-game.md 4·6·9절)', () => {
  it('start plays the sentence slowly (1~2학년); the notebook shows boxes and first letters but never the sentence', async () => {
    const { speak } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    expect(phase()).toBe('writing');
    expect(speak).toHaveBeenCalledWith('I like cats.', 'slow');
    expect(screen.getAllByTestId('notebook-box')).toHaveLength(3);
    expect(screen.getAllByTestId('notebook-hint').map((h) => h.textContent)).toEqual(['I', 'l', 'c']);
    const text = screen.getByTestId('dictation-screen').textContent;
    expect(text).not.toContain('like');
    expect(text).not.toContain('cats');
    expect(screen.queryByTestId('answer-text')).toBeNull();
    expect(screen.queryByTestId('dictation-emoji')).toBeNull();
  });

  it('"아주 천천히" and "다시 듣기" call the speech again; "끊어 듣기" reads word by word and lights the boxes', async () => {
    const { speak } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    fireEvent.click(screen.getByTestId('speaker-button'));
    fireEvent.click(screen.getByTestId('slow-button'));
    expect(speak.mock.calls.map((c) => c[1])).toEqual(['slow', 'slow', 'slower']);
    speak.mockClear();
    fireEvent.click(screen.getByTestId('chunk-button'));
    await flush();
    expect(speak).toHaveBeenCalledWith('I', 'slow');
    expect(screen.getAllByTestId('notebook-box')[0]?.getAttribute('data-glow')).toBe('true');
    await flush(400);
    expect(speak).toHaveBeenCalledWith('like', 'slow');
    expect(screen.getAllByTestId('notebook-box')[1]?.getAttribute('data-glow')).toBe('true');
    await flush(800);
    expect(speak.mock.calls.map((c) => c[0])).toEqual(['I', 'like', 'cats']);
  });

  it('too little writing keeps the answer hidden and says so softly; enough writing opens the comparison', async () => {
    const { speak } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    fireEvent.click(screen.getByTestId('done-writing'));
    expect(phase()).toBe('writing');
    expect(bubble()).toBe('아직 안 썼어요! 들은 대로 써 볼까?');
    expect(screen.queryByTestId('answer-text')).toBeNull();
    write(2);
    fireEvent.click(screen.getByTestId('done-writing'));
    expect(phase()).toBe('writing');
    write(1);
    expect(screen.getByTestId('notebook-canvas').getAttribute('data-stroke-count')).toBe('3');
    speak.mockClear();
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    expect(phase()).toBe('compare');
    expect(screen.queryByTestId('notebook-canvas')).toBeNull();
    expect(screen.getByTestId('answer-text').textContent).toBe('정답: I like cats.');
    expect(screen.getByTestId('ink-view').getAttribute('data-stroke-count')).toBe('3');
    expect(speak).toHaveBeenCalledWith('I like cats.', 'slow');
    expect(bubble()).toBe('글씨가 삐뚤어도 괜찮아, 글자만 맞으면 돼.');
    // 1~2학년: picture; the one meaning strip stays in place (never a second copy)
    expect(screen.getByTestId('dictation-emoji').textContent).toBe('🐱');
    expect(screen.getAllByTestId('dictation-ko')).toHaveLength(1);
  });

  it('tools: undo removes the last stroke, clear empties and undo brings it back', async () => {
    setup();
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    write(3);
    const count = () => screen.getByTestId('notebook-canvas').getAttribute('data-stroke-count');
    fireEvent.click(screen.getByTestId('tool-undo'));
    expect(count()).toBe('2');
    fireEvent.click(screen.getByTestId('tool-clear'));
    expect(count()).toBe('0');
    fireEvent.click(screen.getByTestId('tool-undo'));
    expect(count()).toBe('2');
    fireEvent.click(screen.getByTestId('tool-eraser'));
    expect(screen.getByTestId('notebook-canvas').getAttribute('data-eraser')).toBe('on');
  });

  it('three equal buttons, overlay toggle, "맞았어요" praises then moves on; the end reports a self-checked outcome', async () => {
    const { onFinish, play } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    write(3);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    const checks = screen.getByTestId('self-check');
    expect(checks.getAttribute('role')).toBe('group');
    expect([...checks.querySelectorAll('button')].map((b) => [b.textContent, b.className])).toEqual([
      ['맞았어요', 'dictation-check'],
      ['다시 쓸래요', 'dictation-check'],
      ['틀렸어요', 'dictation-check'],
    ]);
    const sw = screen.getByTestId('overlay-switch');
    expect(sw.getAttribute('aria-checked')).toBe('false');
    fireEvent.click(sw);
    expect(sw.getAttribute('aria-checked')).toBe('true');
    expect(screen.getByTestId('overlay-band')).toBeTruthy();
    expect(screen.getByTestId('notebook-answer').getAttribute('data-style')).toBe('overlay');
    fireEvent.click(sw);
    expect(screen.getByTestId('mine-band')).toBeTruthy();

    fireEvent.click(screen.getByTestId('check-right'));
    expect(phase()).toBe('praised');
    expect(play).toHaveBeenCalledWith('correct');
    expect(bubble()).toBe('와, 잘 썼어!');
    await flush(1600);
    expect(phase()).toBe('writing');
    expect(screen.getByTestId('notebook-canvas').getAttribute('data-stroke-count')).toBe('0');

    // second sentence: "틀렸어요" → thanks, copy step on dotted letters, "다음"
    write(4);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    fireEvent.click(screen.getByTestId('check-wrong'));
    expect(phase()).toBe('copy');
    expect(bubble()).toContain('솔직하게 말해 줘서 고마워.');
    expect(screen.getByTestId('notebook-answer').getAttribute('data-style')).toBe('dash');
    expect(screen.getByTestId('notebook-canvas').getAttribute('data-stroke-count')).toBe('0');
    expect(play).not.toHaveBeenCalledWith('retry');
    fireEvent.click(screen.getByTestId('copy-next'));
    await flush();
    expect(onFinish).toHaveBeenCalledTimes(1);
    const outcome = onFinish.mock.calls[0]?.[0];
    expect(outcome?.results).toEqual([
      { sentenceId: 's1-001', wrongTaps: 0, correct: true, firstTry: true, selfChecked: true },
      { sentenceId: 's1-002', wrongTaps: 1, correct: false, firstTry: false, selfChecked: true },
    ]);
    expect(outcome?.reviewSentenceIds).toEqual(['s1-002']);
  });

  it('"다시 쓸래요" empties the notebook, plays one step slower, and the second comparison has only two buttons', async () => {
    const { speak, onFinish } = setup({ questions: [{ sentence: S1, review: false }] });
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    write(3);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    speak.mockClear();
    fireEvent.click(screen.getByTestId('check-again'));
    await flush();
    expect(phase()).toBe('writing');
    expect(screen.getByTestId('dictation-screen').getAttribute('data-attempt')).toBe('2');
    expect(screen.getByTestId('notebook-canvas').getAttribute('data-stroke-count')).toBe('0');
    expect(speak).toHaveBeenCalledWith('I like cats.', 'slower');
    expect(screen.queryByTestId('answer-text')).toBeNull();
    write(3);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    expect([...screen.getByTestId('self-check').querySelectorAll('button')].map((b) => b.textContent)).toEqual(['맞았어요', '틀렸어요']);
    fireEvent.click(screen.getByTestId('check-right'));
    expect(bubble()).toBe('다시 써서 맞혔어! 대단해!');
    await flush(1600);
    expect(onFinish.mock.calls[0]?.[0].results).toEqual([{ sentenceId: 's1-001', wrongTaps: 1, correct: true, firstTry: false, selfChecked: true }]);
  });

  it('grade 6: word count line, no help on the paper, capital and end mark highlighted with the extra line; meaning, no picture', async () => {
    const s6 = { ...sentence('s6-001', ['Can', 'you', 'help', 'me'], 6), end: '?' as const };
    setup({ grade: 6, band: '5-6', questions: [{ sentence: s6, review: false }] });
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    expect(bubble()).toBe('뜻을 보면서 잘 들어 보자!4단어 문장이에요');
    expect(screen.queryAllByTestId('notebook-box')).toHaveLength(0);
    expect(screen.queryAllByTestId('notebook-dot')).toHaveLength(0);
    // the chunk button is there (same row as grade 1); grade 6 lights nothing
    fireEvent.click(screen.getByTestId('chunk-button'));
    await flush();
    expect(document.querySelector('[data-glow="true"]')).toBeNull();
    write(4);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    expect(screen.getAllByTestId('notebook-emph')).toHaveLength(2);
    expect(bubble()).toBe('글자가 맞는지만 봐 줘! 대문자랑 마침표도 맞았는지 봐 줘!');
    expect(screen.getAllByTestId('dictation-ko')).toHaveLength(1);
    expect(screen.getByTestId('dictation-ko').textContent).toBe('뜻s6-001');
    expect(screen.queryByTestId('dictation-emoji')).toBeNull();
    fireEvent.click(screen.getByTestId('check-wrong'));
    expect(screen.getByTestId('notebook-answer').getAttribute('data-style')).toBe('faint');
  });

  it('no speech on the device: the start shows the spelling puzzle note with a home button, no error words', () => {
    const { onOpenSpelling, onQuit, speak } = setup({ supported: false, result: 'unsupported' });
    fireEvent.click(screen.getByTestId('start-round'));
    expect(phase()).toBe('no-sound');
    expect(screen.getByTestId('dictation-no-sound').textContent).toContain('이 기기는 소리가 안 나요. 철자 퍼즐을 해 볼까요?');
    expect(screen.getByTestId('dictation-no-sound').textContent).not.toMatch(/오류|에러|실패/);
    expect(speak).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId('no-sound-spelling'));
    expect(onOpenSpelling).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId('no-sound-home'));
    expect(onQuit).toHaveBeenCalledTimes(1);
  });

  it('a sentence that does not play: "다시 눌러 볼까?", then the chunk hint, then the spelling note; the screen never stops', async () => {
    setup({ result: 'error' });
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    expect(phase()).toBe('writing');
    expect(bubble()).toBe('다시 눌러 볼까?');
    fireEvent.click(screen.getByTestId('speaker-button'));
    await flush();
    expect(bubble()).toBe('끊어 듣기로 들어 볼까?');
    fireEvent.click(screen.getByTestId('speaker-button'));
    await flush();
    expect(phase()).toBe('no-sound');
  });

  it('quitting asks first and reports nothing', async () => {
    const { onFinish, onQuit } = setup();
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
    write(3);
    fireEvent.click(screen.getByRole('button', { name: '나가기' }));
    fireEvent.click(screen.getByRole('button', { name: '그만하기' }));
    expect(onQuit).toHaveBeenCalledTimes(1);
    expect(onFinish).not.toHaveBeenCalled();
  });
});

describe('keyboard alternative (ADR 0018 9절, dictation-game.md D18)', () => {
  const G3 = [
    { sentence: sentence('s3-001', ['I', 'like', 'cats'], 3), review: false },
    { sentence: sentence('s3-002', ['We', 'run'], 3), review: false },
  ];
  const G6 = [{ sentence: { ...sentence('s6-001', ['Where', 'do', 'you', 'live'], 6), end: '?' as const }, review: false }];
  const typeText = (text: string) => {
    for (const ch of text) {
      if (ch === ' ') fireEvent.click(screen.getByTestId('space-key'));
      else if (/[A-Z]/.test(ch)) {
        fireEvent.click(screen.getByTestId('shift-key'));
        fireEvent.click(screen.getByRole('button', { name: ch }));
      } else if (/[a-z]/.test(ch)) fireEvent.click(screen.getByRole('button', { name: ch }));
      else fireEvent.click(screen.getByRole('button', { name: ch }));
    }
  };
  const begin = async () => {
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
  };

  it('grades 1~2 have no keyboard chip; grade 3 has it next to the listen buttons', async () => {
    setup();
    await begin();
    expect(screen.queryByTestId('mode-keyboard')).toBeNull();
    cleanup();
    setup({ grade: 3, band: '3-4', questions: G3 });
    await begin();
    const chip = screen.getByTestId('mode-keyboard');
    expect(chip.getAttribute('aria-label')).toBe('키보드로 쓰기');
    expect(chip.textContent).toBe('');
    expect(screen.getByTestId('listen-row').contains(chip)).toBe(true);
  });

  it('the chip switches to the keyboard on the same notebook, saves the choice, and the other chip goes back', async () => {
    const onModeChange = vi.fn();
    setup({ grade: 3, band: '3-4', questions: G3, onModeChange });
    await begin();
    fireEvent.click(screen.getByTestId('mode-keyboard'));
    expect(onModeChange).toHaveBeenLastCalledWith('keyboard');
    expect(screen.getByTestId('dictation-screen').getAttribute('data-mode')).toBe('keyboard');
    expect(phase()).toBe('asking');
    expect(screen.queryByTestId('notebook-canvas')).toBeNull();
    expect(screen.getByTestId('notebook').getAttribute('data-mode')).toBe('keyboard');
    expect(screen.getByTestId('letter-keyboard')).toBeTruthy();
    expect(screen.queryByTestId('shift-key')).toBeNull(); // grades 3~5: no capitals or marks
    fireEvent.click(screen.getByTestId('mode-hand'));
    expect(onModeChange).toHaveBeenLastCalledWith(null);
    expect(phase()).toBe('writing');
    expect(screen.getByTestId('notebook-canvas')).toBeTruthy();
  });

  it('typing the sentence (capitals and the end mark not needed for grade 3) is right on the first try', async () => {
    const { onFinish } = setup({ grade: 3, band: '3-4', questions: G3, keyboardFirst: true });
    await begin();
    expect(phase()).toBe('asking');
    typeText('i like cats');
    expect(screen.getByTestId('typed-text').textContent).toBe('내가 쓴 문장: i like cats.');
    fireEvent.click(screen.getByTestId('check-button'));
    expect(phase()).toBe('feedback');
    expect(bubble()).toBe('짠! 잘했어!');
    expect(screen.getByTestId('dictation-ko').textContent).toBe('뜻s3-001');
    await flush(3000);
    expect(phase()).toBe('asking');
    // Second sentence: wrong twice → the answer and "다음"; the dots mark it.
    typeText('we fun');
    fireEvent.click(screen.getByTestId('check-button'));
    expect(bubble()).toBe('한 번 더 들어볼까?');
    expect(screen.getByTestId('dictation-screen').getAttribute('data-attempt')).toBe('2');
    expect(screen.getAllByTestId('typed-word').filter((g) => g.getAttribute('data-state') === 'wrong')).toHaveLength(1);
    await flush(1000);
    expect(screen.getAllByTestId('typed-word').map((g) => g.getAttribute('data-state'))).toEqual(['typed', 'empty']);
    typeText('fun');
    fireEvent.click(screen.getByTestId('check-button'));
    expect(screen.getByTestId('keys-next')).toBeTruthy();
    expect(screen.getByTestId('typed-text').textContent).toBe('내가 쓴 문장: we run.');
    fireEvent.click(screen.getByTestId('keys-next'));
    expect(onFinish).toHaveBeenCalledTimes(1);
    const outcome = onFinish.mock.calls[0]?.[0];
    expect(outcome?.results.map((r) => [r.firstTry, r.correct, r.selfChecked])).toEqual([
      [true, true, undefined],
      [false, false, undefined],
    ]);
  });

  it('an empty word is a nudge, not a try; the hint fills one word once', async () => {
    setup({ grade: 3, band: '3-4', questions: G3, keyboardFirst: true });
    await begin();
    expect(screen.getByTestId('check-button').hasAttribute('disabled')).toBe(true);
    typeText('i');
    fireEvent.click(screen.getByTestId('check-button'));
    expect(bubble()).toBe('아직 빈 단어가 있어! 다 써 볼까?');
    expect(screen.getByTestId('dictation-screen').getAttribute('data-attempt')).toBe('1');
    fireEvent.click(screen.getByTestId('hint-button'));
    expect(screen.getAllByTestId('typed-word').map((g) => g.getAttribute('data-state'))).toEqual(['typed', 'hint', 'empty']);
    expect(screen.getByTestId('hint-button').hasAttribute('disabled')).toBe(true);
  });

  it('grade 6: Shift for one capital, marks; capitals or the mark wrong once = the soft notice, not a try', async () => {
    setup({ grade: 6, band: '5-6', questions: G6, keyboardFirst: true });
    await begin();
    expect(screen.getByTestId('shift-key').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('shift-key'));
    expect(screen.getByTestId('shift-key').getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'W' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'W' }));
    expect(screen.getByTestId('shift-key').getAttribute('aria-pressed')).toBe('false');
    typeText('here do you live.');
    fireEvent.click(screen.getByTestId('check-button'));
    expect(bubble()).toBe('거의 다 왔어! 대문자랑 마침표를 확인해 볼까?');
    expect(screen.getByTestId('dictation-screen').getAttribute('data-attempt')).toBe('1');
    expect(screen.getByTestId('shift-key').getAttribute('data-pulse')).toBe('true');
    fireEvent.click(screen.getByTestId('erase-key'));
    typeText('?');
    fireEvent.click(screen.getByTestId('check-button'));
    expect(phase()).toBe('feedback');
  });

  it('the physical keyboard types too (space and Enter); no text field anywhere', async () => {
    setup({ grade: 4, band: '3-4', questions: G3, keyboardFirst: true });
    await begin();
    for (const key of ['I', ' ', 'l', 'i', 'k', 'e', ' ', 'c', 'a', 't', 's']) fireEvent.keyDown(window, { key });
    expect(screen.getByTestId('typed-text').textContent).toBe('내가 쓴 문장: i like cats.');
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(phase()).toBe('feedback');
    expect(document.querySelector('input, textarea, [contenteditable]')).toBeNull();
  });

  it('a stored keyboard choice is ignored for grades 1~2', async () => {
    setup({ keyboardFirst: true });
    await begin();
    expect(screen.getByTestId('dictation-screen').getAttribute('data-mode')).toBe('ink');
    expect(screen.getByTestId('notebook-canvas')).toBeTruthy();
  });
});

describe('easier dictation: meaning strip, one sound row, new writing help (dictation-game.md 2-2~2-4절, D5·D22)', () => {
  const GRADES_BAND: readonly [Grade, GradeBand][] = [
    [1, '1-2'],
    [2, '1-2'],
    [3, '3-4'],
    [4, '3-4'],
    [5, '5-6'],
    [6, '5-6'],
  ];
  const q = (grade: Grade, words: string[], spell = 1): InkQuestion[] => [{ sentence: { ...sentence(`s${String(grade)}-001`, words, grade, spell), end: '.' }, review: false }];
  const WORDS = ['Cats', 'nap', 'on', 'beds'];
  const begin = async () => {
    fireEvent.click(screen.getByTestId('start-round'));
    await flush();
  };
  const row = () => [...screen.getByTestId('listen-row').querySelectorAll('button')].map((b) => b.getAttribute('data-testid') ?? b.getAttribute('aria-label'));

  it.each(GRADES_BAND)('grade %i: the meaning shows from the first writing screen and has the accessible prefix; no English words', async (grade, band) => {
    setup({ grade, band, questions: q(grade, WORDS) });
    await begin();
    const strip = screen.getByTestId('meaning-strip');
    expect(strip.textContent).toBe(`${grade <= 2 ? '' : '뜻'}뜻: 뜻s${String(grade)}-001`);
    expect(screen.getAllByTestId('dictation-ko')).toHaveLength(1);
    expect(screen.getByTestId('dictation-ko').textContent).toBe(`뜻s${String(grade)}-001`);
    expect(screen.getByTestId('dictation-screen').textContent).not.toMatch(/Cats|nap|beds/);
  });

  it.each(GRADES_BAND)('grade %i: the sound row has the same buttons in the same order', async (grade, band) => {
    setup({ grade, band, questions: q(grade, WORDS) });
    await begin();
    const want = ['speaker-button', 'slow-button', 'chunk-button'];
    expect(row().slice(0, 3)).toEqual(want);
    expect(row()).toHaveLength(grade >= 3 ? 4 : 3);
    expect(screen.getByTestId('slow-button').textContent).toBe(grade <= 2 ? '아주 천천히' : '천천히');
  });

  it('the strip stays in the same parent through writing, comparison and copying (one copy, never twice)', async () => {
    setup({ grade: 4, band: '3-4', questions: q(4, WORDS) });
    await begin();
    const parentOf = () => screen.getByTestId('meaning-strip').parentElement?.getAttribute('data-testid');
    const before = parentOf();
    write(4);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    expect(phase()).toBe('compare');
    expect(parentOf()).toBe(before);
    expect(screen.getAllByTestId('meaning-strip')).toHaveLength(1);
    expect(screen.getAllByTestId('dictation-ko')).toHaveLength(1);
    fireEvent.click(screen.getByTestId('check-wrong'));
    expect(phase()).toBe('copy');
    expect(screen.getAllByTestId('dictation-ko')).toHaveLength(1);
  });

  it('writing help: grade 3 one faint first letter (spell word), grade 4 none, grade 5 dots, grade 6 nothing', async () => {
    setup({ grade: 3, band: '3-4', questions: q(3, WORDS, 2) });
    await begin();
    expect(screen.getAllByTestId('notebook-box')).toHaveLength(4);
    expect(screen.getAllByTestId('notebook-hint').map((h) => h.textContent)).toEqual(['o']);
    cleanup();
    setup({ grade: 4, band: '3-4', questions: q(4, WORDS, 2) });
    await begin();
    expect(screen.getAllByTestId('notebook-box')).toHaveLength(4);
    expect(screen.queryAllByTestId('notebook-hint')).toHaveLength(0);
    cleanup();
    setup({ grade: 5, band: '5-6', questions: q(5, WORDS) });
    await begin();
    expect(screen.getAllByTestId('notebook-dot')).toHaveLength(4);
    expect(screen.queryAllByTestId('notebook-box')).toHaveLength(0);
  });

  it('"끊어 듣기" lights a box in grade 3 and a dot in grade 5', async () => {
    setup({ grade: 3, band: '3-4', questions: q(3, WORDS) });
    await begin();
    fireEvent.click(screen.getByTestId('chunk-button'));
    await flush();
    expect(screen.getAllByTestId('notebook-box')[0]?.getAttribute('data-glow')).toBe('true');
    cleanup();
    setup({ grade: 5, band: '5-6', questions: q(5, WORDS) });
    await begin();
    fireEvent.click(screen.getByTestId('chunk-button'));
    await flush();
    expect(document.querySelector('[data-glow="true"] [data-testid="notebook-dot"]')).not.toBeNull();
  });

  it('bubble lines by grade: writing and comparison', async () => {
    setup({ grade: 2, band: '1-2', questions: q(2, WORDS) });
    await begin();
    expect(bubble()).toBe('뜻을 보면서 잘 들어 보자!');
    write(4);
    fireEvent.click(screen.getByTestId('done-writing'));
    await flush();
    expect(bubble()).toBe('글씨가 삐뚤어도 괜찮아, 글자만 맞으면 돼.');
    expect(bubble()).not.toContain('솔직하게 골라');
  });
});

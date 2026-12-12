import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { ConfettiBurst } from '../../../components/ConfettiBurst';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Icon } from '../../../components/Icon';
import { IconButton } from '../../../components/IconButton';
import { MeaningStrip } from '../../../components/dictation/MeaningStrip';
import { Mascot, type MascotExpression } from '../../../components/Mascot';
import { ProgressDots, type DotStatus } from '../../../components/ProgressDots';
import { SpeakerButton } from '../../../components/SpeakerButton';
import { SpeechBubble } from '../../../components/SpeechBubble';
import { StarIcon } from '../../../components/StarIcon';
import { sentenceText } from '../../../data/dictationSchema';
import {
  DICTATION_CONFIG,
  createDictationState,
  currentDictationQuestion,
  dictationHintsLeft,
  dictationOutcome,
  dictationReducer,
  expectedSlot,
  resumeDictationState,
  type DictationAction,
  type DictationState,
} from '../../../lib/game/dictation';
import {
  createInkDictationState,
  currentInkQuestion,
  inkDictationOutcome,
  inkDictationReducer,
  resumeInkDictationState,
  type InkDictationAction,
  type InkDictationState,
  type InkQuestion,
  type SelfCheck,
} from '../../../lib/game/dictationInk';
import type { RoundOutcome } from '../../../lib/game/round';
import { GAME_TONE } from '../../../lib/gameTone';
import type { Grade, GradeBand } from '../../../lib/grade';
import { notebookLayout, notebookSizeFor, placeAnswer } from '../../../lib/ink/guide';
import { placeTyped, typingLayout } from '../../../lib/ink/typed';
import { hasEnoughInk } from '../../../lib/ink/ink';
import type { Stroke } from '../../../lib/ink/types';
import { CHUNK_GAP_MS, speakWordsInOrder, type ChunkRun } from '../../../lib/speakChunks';
import { DEFAULT_SPEECH_RATE, SLOW_BUTTON_RATE, needsReadingMode, type SpeakResult, type Speaker, type SpeechRate } from '../../../lib/speech';
import { useLetterKeys } from '../../../hooks/useLetterKeys';
import type { KeyboardLayout } from '../../../components/LetterKeyboard';
import { useSound } from '../../../sound/soundContext';
import { useSpeech } from '../../../sound/speechContext';
import { DictationCompare } from './DictationCompare';
import { DictationKeys } from './DictationKeys';
import { DictationWriting } from './DictationWriting';
import { DICTATION_TEXT, KEYS_TEXT, compareLine, writeLine } from './dictationText';
import './DictationScreen.css';

const FLY_SIZE = 56;
const nowMs = () => performance.now();
/** A tap during the praise skips it after this long (no accidental skip from the same tap). */
const SKIP_AFTER_MS = 600;
/** A passing line (empty notebook, full notebook, "다시 눌러 볼까?") shows this long, then the phase line returns. */
const NOTE_MS = 2200;
/** After this many failed plays in a row the no-sound note opens (dictation-game.md 4-1절, T118). */
const FAILS_FOR_NO_SOUND = 3;

/** One step slower for "다시 쓸래요" (1~2학년 only, dictation-game.md 4-1절 6번). */
const SLOWER: Readonly<Record<SpeechRate, SpeechRate>> = { normal: 'slow', slow: 'slower', slower: 'slower' };
/** The wrong words shake, then empty (sentence-dictation.md 4절: 500ms shake). */
const CLEAR_WRONG_MS = 650;
/** The qwerty keyboard needs 10 keys of 56px (sentence-dictation.md 5절: 646px and up). */
const QWERTY_MIN_VIEWPORT = 646;
const keyboardFor = (vw: number): KeyboardLayout => (vw >= QWERTY_MIN_VIEWPORT ? 'qwerty' : 'abc');

export type DictationInput = 'ink' | 'keyboard';

interface DictationScreenProps {
  questions: readonly InkQuestion[];
  band: GradeBand;
  grade: Grade;
  /** Checked on the start tap (free daily limit). */
  canStart: () => boolean;
  onLimit: () => void;
  /** Called exactly once, when the last sentence ends. */
  onFinish: (outcome: RoundOutcome) => void;
  /** "그만하기": back home, nothing saved; the writing goes with the screen. */
  onQuit: () => void;
  /** The no-sound note's "철자 퍼즐" button. */
  onOpenSpelling: () => void;
  /** The profile chose the keyboard (ADR 0018 9절); only grades 3~6 use it. */
  keyboardFirst?: boolean;
  /** The "키보드로 쓰기" / "손글씨로 쓰기" chip was used: save the choice ('keyboard' or null = handwriting). */
  onModeChange?: (mode: 'keyboard' | null) => void;
}

interface Note {
  readonly text: string;
  readonly hint?: string | undefined;
  readonly key: number;
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/**
 * 문장 받아쓰기, handwriting (dictation-game.md 4절, ADR 0018, sentence-dictation-v2.md 안2 "공책 한 장"). Listen, write on
 * the notebook, "다 썼어요", compare with the answer and judge it yourself. The strokes stay in this screen's components
 * (DictationWriting's reducer, then `written` for the comparison) and go when the sentence, the round or the screen ends.
 */
export function DictationScreen({
  questions,
  band,
  grade,
  canStart,
  onLimit,
  onFinish,
  onQuit,
  onOpenSpelling,
  keyboardFirst = false,
  onModeChange,
}: DictationScreenProps) {
  const config = DICTATION_CONFIG[grade];
  const quitNote = GAME_TONE[band].quitNote;
  const { play, unlock } = useSound();
  const speech = useSpeech();
  const reduceMotion = useReducedMotion() ?? false;

  const [state, setState] = useState<InkDictationState>(() => createInkDictationState(questions));
  const stateRef = useRef(state);
  const [written, setWritten] = useState<readonly Stroke[]>([]);
  const [overlay, setOverlay] = useState(false);
  // Phone or tablet notebook, picked when a writing starts (sentence-dictation-v2.md 2절).
  const [size, setSize] = useState(() => notebookSizeFor(window.innerWidth));
  const [keyLayout, setKeyLayout] = useState(() => keyboardFor(window.innerWidth));
  const pickSize = () => {
    setSize(notebookSizeFor(window.innerWidth));
    setKeyLayout(keyboardFor(window.innerWidth));
  };
  // Keyboard alternative (grades 3~6): its own reducer; switching carries the finished sentences over (ADR 0018 9절).
  const [mode, setMode] = useState<DictationInput>(config.keyboard && keyboardFirst ? 'keyboard' : 'ink');
  const [kb, setKb] = useState<DictationState>(() => createDictationState(questions));
  const kbRef = useRef(kb);
  const [caps, setCaps] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const [wrongKey, setWrongKey] = useState(0);
  const [note, setNote] = useState<Note | null>(null);
  const noteId = useRef(0);
  const [mascot, setMascot] = useState<MascotExpression>('default');
  const [jumpKey, setJumpKey] = useState(0);
  const [speakKey, setSpeakKey] = useState(0);
  const [playing, setPlaying] = useState(false);
  const playToken = useRef(0);
  const [glow, setGlow] = useState<{ index: number; key: number } | null>(null);
  const glowId = useRef(0);
  const chunkRef = useRef<ChunkRun | null>(null);
  const failsRef = useRef(0);
  const [noSound, setNoSound] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confetti, setConfetti] = useState<{ key: number; x: number; y: number } | null>(null);
  const [flight, setFlight] = useState<{ id: number; from: { x: number; y: number }; to: { x: number; y: number } } | null>(null);
  const [live, setLive] = useState('');
  const timeoutsRef = useRef<number[]>([]);
  const advanceTimer = useRef<number | null>(null);
  const skipAfterRef = useRef(0);
  const rootRef = useRef<HTMLElement>(null);

  const speaker = useMemo<Speaker>(
    () => ({ supported: speech.supported, speak: speech.speak, cancel: speech.cancel, warmUp: () => undefined }),
    [speech.supported, speech.speak, speech.cancel],
  );

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  // Leaving (quit, round end, unmount): stop the sound and every timer; the strokes go with the components.
  const { cancel: cancelSpeech } = speech;
  useEffect(
    () => () => {
      for (const id of timeoutsRef.current) window.clearTimeout(id);
      if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
      chunkRef.current?.cancel();
      cancelSpeech();
    },
    [cancelSpeech],
  );

  const apply = (action: InkDictationAction): InkDictationState => {
    const next = inkDictationReducer(stateRef.current, action);
    stateRef.current = next;
    setState(next);
    return next;
  };

  const applyKb = (action: DictationAction): DictationState => {
    const next = dictationReducer(kbRef.current, action, config);
    kbRef.current = next;
    setKb(next);
    return next;
  };

  const showNote = (text: string, hint?: string) => {
    noteId.current += 1;
    const key = noteId.current;
    setNote({ text, hint, key });
    later(() => {
      setNote((n) => (n?.key === key ? null : n));
    }, NOTE_MS);
  };

  const stopChunks = () => {
    chunkRef.current?.cancel();
    chunkRef.current = null;
    setGlow(null);
  };

  const heard = (result: SpeakResult) => {
    if (result === 'spoken') {
      failsRef.current = 0;
      return;
    }
    if (result === 'interrupted') return;
    if (result === 'unsupported') {
      setNoSound(true);
      return;
    }
    if (!needsReadingMode(result) && result !== 'timeout') return;
    failsRef.current += 1;
    if (failsRef.current >= FAILS_FOR_NO_SOUND) {
      setNoSound(true);
      return;
    }
    showNote(failsRef.current === 2 && band === '1-2' ? DICTATION_TEXT.tryChunks : DICTATION_TEXT.replay);
  };

  const startPlaying = () => {
    playToken.current += 1;
    setSpeakKey((k) => k + 1);
    setPlaying(true);
    return playToken.current;
  };
  const stopPlaying = (token: number) => {
    if (playToken.current === token) setPlaying(false);
  };

  const speakSentence = (question: InkQuestion | null, rate: SpeechRate) => {
    if (!question) return;
    stopChunks();
    const token = startPlaying();
    void speech.speak(sentenceText(question.sentence), rate).then((result) => {
      stopPlaying(token);
      heard(result);
    });
  };

  const speakChunks = (question: InkQuestion | null) => {
    if (!question) return;
    stopChunks();
    const token = startPlaying();
    const run = speakWordsInOrder(speaker, question.sentence.words, DEFAULT_SPEECH_RATE[band], {
      gapMs: CHUNK_GAP_MS,
      setTimeout: (cb, ms) => window.setTimeout(cb, ms),
      clearTimeout: (handle) => {
        window.clearTimeout(handle as number);
      },
      onWordStart: (index) => {
        glowId.current += 1;
        setGlow({ index, key: glowId.current });
      },
    });
    chunkRef.current = run;
    void run.done.then((result) => {
      if (chunkRef.current === run) {
        chunkRef.current = null;
        setGlow(null);
      }
      stopPlaying(token);
      heard(result);
    });
  };

  const finishRound = (outcome: RoundOutcome | null) => {
    if (outcome) onFinish(outcome);
  };

  /** Next sentence (or the end): the writing and the comparison go, the new sentence plays. */
  const moveOn = (next: InkDictationState) => {
    pickSize();
    setWritten([]);
    setOverlay(false);
    setNote(null);
    setMascot('default');
    setFlight(null);
    if (next.phase === 'done') {
      finishRound(inkDictationOutcome(next));
      return;
    }
    speakSentence(currentInkQuestion(next), DEFAULT_SPEECH_RATE[band]);
  };

  /** Keyboard mode: next sentence (or the end). */
  const moveOnKeys = (next: DictationState) => {
    pickSize();
    setCaps(false);
    setNote(null);
    setMascot('default');
    setFlight(null);
    if (next.phase === 'done') {
      finishRound(dictationOutcome(next));
      return;
    }
    speakSentence(currentDictationQuestion(next), DEFAULT_SPEECH_RATE[band]);
  };

  const keysPraised = () => kbRef.current.phase === 'feedback' && kbRef.current.lastFeedback === 'correct';
  const praising = () => (mode === 'keyboard' ? keysPraised() : stateRef.current.phase === 'praised');

  const advanceFromPraise = () => {
    if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    if (mode === 'keyboard') {
      if (keysPraised()) moveOnKeys(applyKb({ type: 'next' }));
      return;
    }
    if (stateRef.current.phase !== 'praised') return;
    moveOn(apply({ type: 'next' }));
  };

  const start = () => {
    unlock();
    if (!canStart()) {
      onLimit();
      return;
    }
    if (!speech.supported) {
      setNoSound(true);
      return;
    }
    pickSize();
    if (mode === 'keyboard') {
      const next = applyKb({ type: 'start' });
      if (next.phase === 'done') {
        finishRound(dictationOutcome(next));
        return;
      }
      speakSentence(currentDictationQuestion(next), DEFAULT_SPEECH_RATE[band]);
      return;
    }
    const next = apply({ type: 'start' });
    if (next.phase === 'done') {
      finishRound(inkDictationOutcome(next));
      return;
    }
    speakSentence(currentInkQuestion(next), DEFAULT_SPEECH_RATE[band]);
  };

  const onDone = (strokes: readonly Stroke[]) => {
    const question = currentInkQuestion(stateRef.current);
    if (!question) return;
    // Not enough writing: the answer stays hidden (an empty notebook never opens it, ADR 0018 5절).
    if (!hasEnoughInk(strokes, question.sentence.words.length)) {
      setMascot('think');
      showNote(DICTATION_TEXT.empty);
      setLive(DICTATION_TEXT.empty);
      return;
    }
    stopChunks();
    setWritten(strokes);
    setOverlay(false);
    setNote(null);
    setMascot('think');
    apply({ type: 'finishWriting' });
    setLive('정답이 나왔어요. 내 글씨와 비교해 봐요');
    speakSentence(question, DEFAULT_SPEECH_RATE[band]);
  };

  const launchStar = (index: number, from: string) => {
    const dot = rootRef.current?.querySelector(`[data-dot="${String(index)}"]`);
    const button = rootRef.current?.querySelector(`[data-testid="${from}"]`);
    if (reduceMotion || !dot || !button) return;
    setFlight({ id: Date.now(), from: center(button), to: center(dot) });
  };

  /** "맞았어요" / a right keyboard sentence: sound, Mongle's jump, confetti, the star, then the next sentence. */
  const celebrate = (index: number, from: string, line: string) => {
    play('correct');
    setMascot('happy');
    setJumpKey((k) => k + 1);
    setLive(line);
    const button = rootRef.current?.querySelector(`[data-testid="${from}"]`);
    const c = button ? center(button) : { x: 0, y: 0 };
    setConfetti({ key: Date.now(), x: c.x, y: c.y });
    launchStar(index, from);
    skipAfterRef.current = nowMs() + SKIP_AFTER_MS;
    if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = window.setTimeout(advanceFromPraise, GAME_TONE[band].advanceMs);
  };

  const onChoose = (choice: SelfCheck) => {
    const before = stateRef.current;
    const question = currentInkQuestion(before);
    const next = apply({ type: 'choose', choice });
    if (next === before || !question) return;
    if (choice === 'right') {
      celebrate(before.index, 'check-right', DICTATION_TEXT.right);
      return;
    }
    if (choice === 'again') {
      pickSize();
      setWritten([]);
      setOverlay(false);
      setMascot('default');
      showNote(DICTATION_TEXT.again);
      setLive(DICTATION_TEXT.again);
      const rate = DEFAULT_SPEECH_RATE[band];
      speakSentence(question, band === '1-2' ? SLOWER[rate] : rate);
      return;
    }
    // "틀렸어요": thanks (no star, no scolding), then copy the answer once.
    setMascot('retry');
    setNote(null);
    setLive(`${DICTATION_TEXT.thanks} ${DICTATION_TEXT.together}`);
  };

  /* ---------- keyboard alternative (ADR 0018 9절) ---------- */

  const onKeyLetter = (letter: string) => {
    applyKb({ type: 'key', key: letter });
    if (caps && /^[A-Za-z]$/.test(letter)) setCaps(false);
  };
  const onKeyErase = () => {
    applyKb({ type: 'erase' });
  };
  const onKeyHint = () => {
    const before = kbRef.current;
    const next = applyKb({ type: 'hint' });
    if (next !== before) setLive('힌트로 단어 하나를 채웠어요');
  };
  const onKeyCheck = () => {
    const before = kbRef.current;
    const question = currentDictationQuestion(before);
    const next = applyKb({ type: 'submit' });
    if (next === before || !question) return;
    if (next.phase === 'feedback') {
      stopChunks();
      if (next.lastFeedback === 'correct') {
        celebrate(before.index, 'check-button', KEYS_TEXT.right);
        speakSentence(question, DEFAULT_SPEECH_RATE[band]);
        return;
      }
      // Second wrong try: the answer is on the line, with its sound; "다음" goes on.
      setMascot('default');
      setNote(null);
      setLive(`${KEYS_TEXT.reveal}. 정답: ${question.sentence.words.join(' ')}${question.sentence.end}`);
      speakSentence(question, DEFAULT_SPEECH_RATE[band]);
      return;
    }
    if (next.nudge !== before.nudge && next.nudge !== null) {
      setMascot('think');
      showNote(KEYS_TEXT.empty);
      setLive(KEYS_TEXT.empty);
      return;
    }
    if (next.lastFeedback === 'almost' && !before.almostShown) {
      setMascot('think');
      showNote(KEYS_TEXT.almost);
      setLive(KEYS_TEXT.almost);
      setPulseKey((k) => k + 1);
      return;
    }
    if (next.lastFeedback === 'wrong' && next.wrong) {
      play('retry');
      setMascot('retry');
      showNote(KEYS_TEXT.wrong);
      setLive(KEYS_TEXT.wrong);
      setWrongKey((k) => k + 1);
      later(() => {
        applyKb({ type: 'clearWrong' });
      }, CLEAR_WRONG_MS);
      speakSentence(question, DEFAULT_SPEECH_RATE[band]);
    }
  };
  const onKeyNext = () => {
    if (kbRef.current.phase !== 'feedback') return;
    moveOnKeys(applyKb({ type: 'next' }));
  };

  /** "키보드로 쓰기": only before anything was judged on this sentence (a mode switch is never a free retry). */
  const toKeyboard = () => {
    const s = stateRef.current;
    if (!config.keyboard || s.phase !== 'writing' || s.attempt !== 1) return;
    const next = resumeDictationState(questions, s.index, s.results);
    kbRef.current = next;
    setKb(next);
    setCaps(false);
    setNote(null);
    setMascot('default');
    pickSize();
    setMode('keyboard');
    setLive('키보드로 쓰기로 바꿨어요');
    onModeChange?.('keyboard');
  };
  const toHand = () => {
    const k = kbRef.current;
    if (k.phase !== 'asking' || k.attempts !== 0) return;
    const next = resumeInkDictationState(questions, k.index, k.results, stateRef.current.writeKey + 1);
    stateRef.current = next;
    setState(next);
    setNote(null);
    setMascot('default');
    pickSize();
    setMode('ink');
    setLive('손글씨로 쓰기로 바꿨어요');
    onModeChange?.(null);
  };

  useLetterKeys(
    mode === 'keyboard' && kb.phase === 'asking' && !confirmOpen && !noSound,
    { onLetter: onKeyLetter, onErase: onKeyErase, onSubmit: onKeyCheck },
    { strict: config.strict },
  );

  const onCopyDone = () => {
    if (stateRef.current.phase !== 'copy') return;
    moveOn(apply({ type: 'copyDone' }));
  };

  const openConfirm = () => {
    if (advanceTimer.current !== null) window.clearTimeout(advanceTimer.current);
    advanceTimer.current = null;
    stopChunks();
    speech.cancel();
    setConfirmOpen(true);
  };
  const stay = () => {
    setConfirmOpen(false);
    if (praising()) advanceTimer.current = window.setTimeout(advanceFromPraise, SKIP_AFTER_MS);
  };

  const question = currentInkQuestion(state);
  const sentence = question?.sentence ?? null;
  const { writeKey, phase } = state;
  // The notebook layout is fixed for each writing (a rotation rescales it, the writing stays where it was).
  const layout = useMemo(() => (sentence ? notebookLayout(grade, sentence, size) : null), [grade, sentence, size]);

  const typing = mode === 'keyboard';
  const kbQuestion = currentDictationQuestion(kb);
  const kbSentence = kbQuestion?.sentence ?? null;
  const tail = kbSentence && !config.strict ? kbSentence.end : '';
  const typed = useMemo(() => {
    if (!kbSentence) return null;
    const layout = typingLayout(size);
    // Room for the whole answer from the start, so the paper does not grow while typing.
    const answer = kbSentence.words.map((_, i) => expectedSlot(kbSentence, i, config.strict));
    return { layout, lines: placeTyped(layout, answer, tail).lines };
  }, [kbSentence, size, config.strict, tail]);
  const round = typing
    ? { index: kb.index, results: kb.results, ready: kb.phase === 'ready', done: kb.phase === 'done' }
    : { index: state.index, results: state.results, ready: phase === 'ready', done: phase === 'done' };

  const dots: DotStatus[] = questions.map((_, i) => {
    const result = round.results[i];
    if (result) return result.firstTry ? 'correct' : 'revealed';
    return i === round.index && !round.ready && !round.done ? 'current' : 'todo';
  });

  const phaseLine = (): { text: string; hint?: string | undefined } => {
    if (typing) {
      if (!kbSentence) return { text: DICTATION_TEXT.readyLine };
      if (kb.phase === 'feedback') return { text: kb.lastFeedback === 'correct' ? KEYS_TEXT.right : KEYS_TEXT.reveal };
      return grade === 6 ? { text: KEYS_TEXT.listen, hint: DICTATION_TEXT.wordCount(kbSentence.words.length) } : { text: KEYS_TEXT.listen };
    }
    if (!sentence) return { text: DICTATION_TEXT.readyLine };
    if (phase === 'compare') return compareLine(grade);
    if (phase === 'praised') return { text: state.attempt === 2 ? DICTATION_TEXT.praiseSecond : DICTATION_TEXT.praise[band] };
    if (phase === 'copy') return { text: DICTATION_TEXT.thanks, hint: DICTATION_TEXT.together };
    return writeLine(grade, sentence.words.length);
  };
  const line = note ?? { ...phaseLine(), key: -1 };
  const lineKey = note ? `n${String(note.key)}` : typing ? `k${kb.phase}-${String(kb.index)}` : `${phase}-${String(writeKey)}`;

  const coach = (
    <div className="dictation-coach" data-testid="dictation-coach">
      <motion.span
        key={`j${String(jumpKey)}`}
        className="dictation-mascot"
        data-testid="dictation-mascot"
        data-expression={mascot}
        data-listening={playing ? 'true' : undefined}
        initial={false}
        animate={reduceMotion || jumpKey === 0 || mascot !== 'happy' ? {} : { y: [0, -16, 0] }}
        transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
      >
        <Mascot expression={mascot} size="var(--dictation-mascot)" />
      </motion.span>
      <div className="dictation-bubble-slot">
        {playing ? (
          <span className="dictation-eq" aria-hidden="true" data-testid="listening">
            <i />
            <i />
            <i />
            <i />
          </span>
        ) : null}
        {/* One grid cell: the leaving bubble fades over the new one, nothing below moves. */}
        <div className="dictation-bubble-stack">
          <AnimatePresence initial={false}>
            <SpeechBubble key={lineKey} text={line.text} hint={line.hint} testId="dictation-bubble" className={note || (!typing && phase === 'copy') ? 'dictation-bubble--soft' : !typing && phase === 'compare' && grade === 6 ? 'dictation-bubble--long' : undefined} />
          </AnimatePresence>
        </div>
      </div>
    </div>
  );

  const listenQuestion = typing ? kbQuestion : question;
  // The chip shows only before anything was judged on this sentence (ADR 0018 9절; grades 1~2 have none).
  const modeChip = !config.keyboard ? null : typing ? (
    kb.phase === 'asking' && kb.attempts === 0 ? (
      <IconButton icon="game-dictation" aria-label={KEYS_TEXT.toHand} className="dictation-mode-chip" data-testid="mode-hand" onClick={toHand} />
    ) : null
  ) : phase === 'writing' && state.attempt === 1 ? (
    <IconButton icon="keyboard" aria-label={KEYS_TEXT.toKeyboard} className="dictation-mode-chip" data-testid="mode-keyboard" onClick={toKeyboard} />
  ) : null;
  const listenRow = listenQuestion ? (
    <div className="dictation-listen" data-testid="listen-row">
      <SpeakerButton
        pulseKey={speakKey}
        label="문장 다시 듣기"
        onPress={() => {
          speakSentence(listenQuestion, DEFAULT_SPEECH_RATE[band]);
        }}
      />
      <Button
        variant="secondary"
        sound={null}
        className="dictation-pill"
        data-testid="slow-button"
        onClick={() => {
          speakSentence(listenQuestion, SLOW_BUTTON_RATE[band]);
        }}
      >
        <Icon name="turtle" />
        {band === '1-2' ? DICTATION_TEXT.slower : DICTATION_TEXT.slow}
      </Button>
      <Button
        variant="secondary"
        sound={null}
        className="dictation-pill"
        data-testid="chunk-button"
        data-active={glow ? 'true' : undefined}
        onClick={() => {
          speakChunks(listenQuestion);
        }}
      >
        <Icon name="chunk" />
        {DICTATION_TEXT.chunks}
      </Button>
      {modeChip}
    </div>
  ) : null;

  // The meaning strip sits under the sound row in every step of the sentence, in the same parent (never redrawn below).
  const stripKo = (typing ? kbSentence : sentence)?.ko ?? null;
  const head = (popStrip: boolean) => (
    <>
      {coach}
      {listenRow}
      {stripKo ? <MeaningStrip ko={stripKo} grade={grade} pop={popStrip} /> : null}
    </>
  );

  const copyAnswer = layout && sentence && phase === 'copy' ? placeAnswer(layout, sentence) : null;

  return (
    <main
      ref={rootRef}
      className="dictation"
      data-testid="dictation-screen"
      data-phase={noSound ? 'no-sound' : typing ? kb.phase : phase}
      data-mode={typing ? 'keyboard' : 'ink'}
      data-attempt={typing ? kb.attempts + 1 : state.attempt}
      data-band={band}
      data-grade-level={grade}
      data-speaking={playing ? 'true' : 'false'}
      onClick={() => {
        if (praising() && !confirmOpen && nowMs() >= skipAfterRef.current) advanceFromPraise();
      }}
    >
      <div className="dictation-top">
        <IconButton
          icon="back"
          aria-label="나가기"
          onClick={(e) => {
            e.stopPropagation();
            openConfirm();
          }}
        />
        <ProgressDots statuses={dots} current={round.index} />
        <span aria-hidden="true" />
      </div>

      {noSound ? (
        <div className="dictation-ready" data-testid="dictation-no-sound">
          <Mascot expression="default" size="calc(var(--mascot-game-size) * 1.6)" />
          <p className="dictation-ready-line">{DICTATION_TEXT.noSound}</p>
          <div className="dictation-ready-actions">
            <Button onClick={onOpenSpelling} data-testid="no-sound-spelling">
              <Icon name="game-spell" size={28} />
              {DICTATION_TEXT.noSoundSpelling}
            </Button>
            <Button variant="secondary" onClick={onQuit} data-testid="no-sound-home">
              <Icon name="home" size={24} />
              {DICTATION_TEXT.noSoundHome}
            </Button>
          </div>
        </div>
      ) : round.ready ? (
        <div className="dictation-ready">
          <Mascot expression="cheer" size="calc(var(--mascot-game-size) * 1.6)" />
          <p className="dictation-ready-line">{DICTATION_TEXT.readyLine}</p>
          <Button className="dictation-start" onClick={start} data-testid="start-round">
            <Icon name="play" size={28} />
            시작!
          </Button>
        </div>
      ) : typing && kbQuestion && kbSentence && typed ? (
        <motion.div
          key={`k${String(kb.index)}`}
          className="dictation-body"
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        >
          <DictationKeys
            layout={typed.layout}
            lines={typed.lines}
            slots={kb.line}
            cursor={kb.cursor}
            tail={tail}
            wrong={kb.wrong?.line ?? []}
            wrongKey={wrongKey}
            hinted={kb.locked}
            finished={kb.phase !== 'asking'}
            top={head(kb.phase === 'asking')}
            reveal={kb.phase === 'feedback' ? { sentence: kbSentence, picture: config.showPicture } : null}
            keyboard={keyLayout}
            marks={config.strict}
            caps={caps}
            pulse={pulseKey > 0 && kb.almostShown && kb.phase === 'asking' ? ['shift', kbSentence.end] : []}
            pulseKey={pulseKey}
            hintsLeft={dictationHintsLeft(kb, config)}
            showNext={kb.phase === 'feedback' && kb.lastFeedback === 'reveal'}
            onLetter={onKeyLetter}
            onErase={onKeyErase}
            onShift={() => {
              setCaps((c) => !c);
            }}
            onHint={onKeyHint}
            onCheck={onKeyCheck}
            onNext={onKeyNext}
          />
        </motion.div>
      ) : !typing && question && sentence && layout ? (
        <motion.div
          key={`${String(state.index)}-${phase === 'copy' ? 'c' : 'w'}`}
          className="dictation-body"
          initial={reduceMotion ? false : { opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
        >
          {phase === 'writing' ? (
            <DictationWriting
              key={`w${String(writeKey)}`}
              layout={layout}
              lines={layout.lines}
              showGuide
              glow={grade === 6 ? null : glow}
              top={head(true)}
              actionLabel={DICTATION_TEXT.done}
              actionTestId="done-writing"
              actionVariant="primary"
              onAction={onDone}
              onFull={() => {
                showNote(DICTATION_TEXT.full);
              }}
            />
          ) : phase === 'copy' && copyAnswer ? (
            <DictationWriting
              key={`c${String(writeKey)}`}
              layout={layout}
              lines={Math.max(layout.lines, copyAnswer.lines)}
              showGuide={layout.guide.kind === 'boxes'}
              hints={false}
              glow={null}
              answer={{ letters: copyAnswer.letters, style: grade <= 4 ? 'dash' : 'faint' }}
              top={head(false)}
              note={<span className="dictation-tag dictation-tag--answer">{grade <= 4 ? DICTATION_TEXT.copyDash : DICTATION_TEXT.copyFaint}</span>}
              actionLabel={DICTATION_TEXT.next}
              actionTestId="copy-next"
              actionVariant="secondary"
              onAction={onCopyDone}
              onFull={() => {
                showNote(DICTATION_TEXT.full);
              }}
            />
          ) : (
            <DictationCompare
              layout={layout}
              sentence={sentence}
              strokes={written}
              overlay={overlay}
              emphasize={grade === 6}
              showPicture={config.showPicture}
              secondTry={state.attempt === 2}
              locked={phase === 'praised'}
              top={head(false)}
              onToggleOverlay={() => {
                setOverlay((o) => !o);
              }}
              onChoose={onChoose}
            />
          )}
        </motion.div>
      ) : null}

      <p className="sr-only" aria-live="polite" data-testid="dictation-live">
        {live}
      </p>

      {confetti && !reduceMotion
        ? createPortal(
            <div key={confetti.key} className="dictation-confetti" style={{ left: confetti.x, top: confetti.y }}>
              <ConfettiBurst count={band === '5-6' ? 6 : 10} radius={90} />
            </div>,
            document.body,
          )
        : null}
      {flight
        ? createPortal(
            <motion.div
              key={flight.id}
              className="flying-star"
              data-testid="flying-star"
              initial={{ x: flight.from.x - FLY_SIZE / 2, y: flight.from.y - FLY_SIZE / 2, scale: 0 }}
              animate={{
                x: [flight.from.x - FLY_SIZE / 2, flight.from.x - FLY_SIZE / 2, flight.to.x - FLY_SIZE / 2],
                y: [flight.from.y - FLY_SIZE / 2, flight.from.y - FLY_SIZE / 2 - 32, flight.to.y - FLY_SIZE / 2],
                scale: [0, 1.3, 0.33],
              }}
              transition={{ duration: 0.7, times: [0, 0.29, 1], ease: [0.65, 0, 0.35, 1] }}
              onAnimationComplete={() => {
                setFlight(null);
              }}
            >
              <StarIcon filled size={FLY_SIZE} />
            </motion.div>,
            document.body,
          )
        : null}

      <ConfirmDialog open={confirmOpen} title="그만할까요?" note={quitNote} stayLabel="계속하기" leaveLabel="그만하기" onStay={stay} onLeave={onQuit} />
    </main>
  );
}

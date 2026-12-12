import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { ChoiceCard, type ChoiceState } from '../../../components/ChoiceCard';
import { ConfettiBurst } from '../../../components/ConfettiBurst';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Icon } from '../../../components/Icon';
import { IconButton } from '../../../components/IconButton';
import { Mascot, type MascotExpression } from '../../../components/Mascot';
import { ProgressDots, type DotStatus } from '../../../components/ProgressDots';
import { SpeakerButton } from '../../../components/SpeakerButton';
import { SpeechBubble } from '../../../components/SpeechBubble';
import { StarIcon } from '../../../components/StarIcon';
import { WordSlot } from '../../../components/WordSlot';
import {
  LISTEN_CONFIG,
  createListenState,
  listenOutcome,
  listenReducer,
  type ListenAction,
  type ListenOutcome,
  type ListenQuestion,
  type ListenState,
} from '../../../lib/game/listen';
import { GAME_TONE } from '../../../lib/gameTone';
import type { Grade, GradeBand } from '../../../lib/grade';
import {
  WORD_SLOW_BUTTON_RATE,
  WORD_SPEECH_RATE,
  needsReadingMode,
  soundFixFor,
  type SpeechRate,
} from '../../../lib/speech';
import { useSound } from '../../../sound/soundContext';
import { useSpeech } from '../../../sound/speechContext';
import './ListenScreen.css';
import { noticeMs } from './notice';

const FLY_SIZE = 56;
/** Event-time clock (module level: only ever called from handlers and timers). */
const nowMs = () => performance.now();
/** Taps on the screen skip the wait after this long (first-game-screens.md 2-5, 2-7). */
const SKIP_AFTER_CORRECT_MS = 600;
const SKIP_AFTER_REVEAL_MS = 800;
const REVEAL_DELAY_MS = 400;
const REVEAL_TOTAL_MS = 2000;
const RETRY_BUBBLE_MS = 2000;

interface Flight {
  readonly id: number;
  readonly from: { x: number; y: number };
  readonly to: { x: number; y: number };
  readonly delay: number;
  readonly last: boolean;
}

interface ListenScreenProps {
  questions: readonly ListenQuestion[];
  band: GradeBand;
  grade: Grade;
  /** Checked on the start tap (free daily limit, T40). */
  canStart: () => boolean;
  onLimit: () => void;
  /** Called exactly once, when the last question ends. */
  onFinish: (outcome: ListenOutcome) => void;
  /** "그만하기": back home, nothing saved. */
  onQuit: () => void;
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** 듣고 그림 고르기 (T12, first-game-screens.md 2절). Game rules live in lib/game/listen.ts. */
export function ListenScreen({ questions, band, grade, canStart, onLimit, onFinish, onQuit }: ListenScreenProps) {
  const config = LISTEN_CONFIG[grade];
  const tone = GAME_TONE[band];
  const { play, unlock } = useSound();
  const speech = useSpeech();
  const reduceMotion = useReducedMotion() ?? false;

  const [state, setState] = useState<ListenState>(() => createListenState(questions));
  const stateRef = useRef(state);
  const timerRef = useRef<number | null>(null);
  const skipAfterRef = useRef(0);
  const noticeShownRef = useRef(false);
  const timeoutsRef = useRef<number[]>([]);
  const rootRef = useRef<HTMLElement>(null);
  const flightId = useRef(0);
  const bubbleId = useRef(0);

  const [bubble, setBubble] = useState<{ text: string; hint?: string; dismissable?: boolean; key: number } | null>(null);
  const [showWord, setShowWord] = useState(false);
  const [mascot, setMascot] = useState<MascotExpression>('default');
  const [jumpKey, setJumpKey] = useState(0);
  const [nudgeKey, setNudgeKey] = useState(0);
  const [speakKey, setSpeakKey] = useState(0);
  const [confetti, setConfetti] = useState<{ key: number; x: number; y: number } | null>(null);
  const [flights, setFlights] = useState<Flight[]>([]);
  const [pendingDot, setPendingDot] = useState<number | null>(null);
  const [landedDot, setLandedDot] = useState<number | null>(null);
  const [live, setLive] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
    return id;
  }, []);

  useEffect(
    () => () => {
      for (const id of timeoutsRef.current) window.clearTimeout(id);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      speech.cancel();
    },
    // unmount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // A fresh round starts listening again; reading mode returns only if speech fails again.
  const { resetReadingMode } = speech;
  useEffect(() => {
    resetReadingMode();
  }, [resetReadingMode]);

  const apply = (action: ListenAction): ListenState => {
    const next = listenReducer(stateRef.current, action, config);
    stateRef.current = next;
    setState(next);
    return next;
  };

  const showBubble = (text: string, ms: number, extra: { hint?: string | undefined; dismissable?: boolean } = {}) => {
    bubbleId.current += 1;
    const key = bubbleId.current;
    setBubble({ text, key, ...(extra.hint ? { hint: extra.hint } : {}), ...(extra.dismissable ? { dismissable: true } : {}) });
    later(() => {
      setBubble((b) => (b?.key === key ? null : b));
    }, ms);
  };

  const speakWord = (word: string, rate: SpeechRate) => {
    setSpeakKey((k) => k + 1);
    void speech.speak(word, rate).then((result) => {
      if (needsReadingMode(result) && !noticeShownRef.current) {
        noticeShownRef.current = true;
        const fix = soundFixFor(result, speech.env);
        const hint = fix ? tone.readingHint[fix] : undefined;
        showBubble(tone.readingNotice, noticeMs(hint), { hint, dismissable: true });
      }
    });
  };

  const clearTimer = () => {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const advance = () => {
    clearTimer();
    if (stateRef.current.phase !== 'feedback') return;
    const next = apply({ type: 'next' });
    setShowWord(false);
    setBubble(null);
    setMascot('default');
    setFlights([]);
    setPendingDot(null);
    if (next.phase === 'done') {
      const outcome = listenOutcome(next);
      if (outcome) onFinish(outcome);
      return;
    }
    const question = next.questions[next.index];
    if (question) speakWord(question.answer.word, WORD_SPEECH_RATE[grade]);
  };

  const scheduleAdvance = (ms: number) => {
    clearTimer();
    timerRef.current = window.setTimeout(advance, ms);
  };

  const start = () => {
    // First tap of the round: wake Web Audio while the gesture still counts (autoplay policy, iOS).
    unlock();
    if (!canStart()) {
      onLimit();
      return;
    }
    const next = apply({ type: 'start' });
    const question = next.questions[next.index];
    // Inside the tap handler: iOS only lets speech start from a user gesture.
    if (question) speakWord(question.answer.word, WORD_SPEECH_RATE[grade]);
  };

  const launchStars = (card: HTMLElement, dotIndex: number) => {
    const dot = rootRef.current?.querySelector(`[data-dot="${dotIndex}"]`);
    if (reduceMotion || !dot) {
      setLandedDot(dotIndex);
      return;
    }
    const from = center(card);
    const to = center(dot);
    setPendingDot(dotIndex);
    setFlights(
      Array.from({ length: tone.flyingStars }, (_, i) => {
        flightId.current += 1;
        return { id: flightId.current, from, to, delay: i * 0.08, last: i === tone.flyingStars - 1 };
      }),
    );
  };

  const choose = (wordId: string, card: HTMLElement) => {
    const before = stateRef.current;
    const next = apply({ type: 'choose', wordId });
    if (next === before) return;
    const question = next.questions[next.index];
    if (!question) return;

    if (next.lastFeedback === 'correct') {
      play('correct');
      setLive('맞았어요');
      setBubble(null);
      setShowWord(true);
      setMascot('cheer');
      setJumpKey((k) => k + 1);
      later(() => {
        setMascot('default');
      }, 900);
      const c = center(card);
      flightId.current += 1;
      setConfetti({ key: flightId.current, x: c.x, y: c.y });
      launchStars(card, next.index);
      skipAfterRef.current = nowMs() + SKIP_AFTER_CORRECT_MS;
      scheduleAdvance(tone.advanceMs);
    } else if (next.lastFeedback === 'retry') {
      play('retry');
      setLive('다시 골라 봐요');
      setMascot('retry');
      setNudgeKey((k) => k + 1);
      showBubble(tone.retryBubble, RETRY_BUBBLE_MS);
    } else {
      play('retry');
      setLive('정답을 알려줬어요');
      setMascot('default');
      setBubble(null);
      setLandedDot(next.index);
      later(() => {
        if (stateRef.current.phase !== 'feedback' || stateRef.current.index !== next.index) return;
        setShowWord(true);
        showBubble(tone.revealBubble, REVEAL_TOTAL_MS);
        speakWord(question.answer.word, 'slow');
      }, REVEAL_DELAY_MS);
      skipAfterRef.current = nowMs() + SKIP_AFTER_REVEAL_MS;
      scheduleAdvance(REVEAL_TOTAL_MS);
    }
  };

  const openConfirm = () => {
    clearTimer();
    speech.cancel();
    setConfirmOpen(true);
  };
  const stay = () => {
    setConfirmOpen(false);
    if (stateRef.current.phase === 'feedback') scheduleAdvance(SKIP_AFTER_CORRECT_MS);
  };

  const question = state.questions[state.index];
  const reading = speech.readingMode;
  const inRound = state.phase === 'asking' || state.phase === 'feedback';
  const dots: DotStatus[] = state.questions.map((_, i) => {
    const result = state.results[i];
    if (pendingDot === i) return 'current';
    if (result) return result.correct ? 'correct' : 'revealed';
    return i === state.index && inRound ? 'current' : 'todo';
  });

  const choiceState = (id: string): ChoiceState => {
    if (!question) return 'idle';
    if (state.wrongChoiceIds.includes(id)) return 'wrong';
    if (state.phase === 'feedback') {
      if (id === question.answer.id) return state.lastFeedback === 'reveal' ? 'reveal' : 'correct';
      return 'faded';
    }
    return 'idle';
  };

  const word = question && inRound && (reading || showWord) ? question.answer.word : null;
  const meaning = question && showWord && tone.showMeaning ? question.answer.meaningKo : null;

  return (
    <main
      ref={rootRef}
      className="listen"
      data-testid="listen-screen"
      data-phase={state.phase}
      data-reading={reading ? 'true' : 'false'}
      onClick={() => {
        if (stateRef.current.phase === 'feedback' && !confirmOpen && nowMs() >= skipAfterRef.current) advance();
      }}
    >
      <div className="listen-top">
        <IconButton
          icon="back"
          aria-label="나가기"
          onClick={(e) => {
            e.stopPropagation();
            openConfirm();
          }}
        />
        <ProgressDots statuses={dots} current={state.index} />
        <span aria-hidden="true" />
      </div>
      {landedDot !== null ? <LandedDot index={landedDot} root={rootRef} /> : null}

      {state.phase === 'ready' ? (
        <div className="listen-ready">
          <Mascot expression="cheer" size="calc(var(--mascot-game-size) * 1.6)" />
          <Button className="listen-start" onClick={start} data-testid="start-round">
            <Icon name="play" size={28} />
            시작!
          </Button>
        </div>
      ) : question && inRound ? (
        <div className="listen-body">
          <div className="listen-mascot-row">
            <motion.span
              key={`j${jumpKey}-${nudgeKey}`}
              className="listen-mascot"
              data-testid="listen-mascot"
              data-expression={mascot}
              initial={false}
              animate={
                reduceMotion
                  ? {}
                  : jumpKey > 0 && mascot === 'cheer' && state.lastFeedback === 'correct'
                    ? { y: [0, tone.jumpY, 0] }
                    : nudgeKey > 0 && state.lastFeedback === 'retry'
                      ? { y: [0, -4, 0] }
                      : {}
              }
              transition={{ duration: state.lastFeedback === 'correct' ? 0.5 : 0.16, ease: [0.34, 1.56, 0.64, 1] }}
            >
              <Mascot expression={mascot} size="var(--mascot-game-size)" />
            </motion.span>
            <div className="listen-bubble-slot">
              <AnimatePresence>
                {bubble ? <SpeechBubble
                    key={bubble.key}
                    text={bubble.text}
                    hint={bubble.hint}
                    testId="listen-bubble"
                    onDismiss={
                      bubble.dismissable
                        ? () => {
                            const { key } = bubble;
                            setBubble((b) => (b?.key === key ? null : b));
                          }
                        : undefined
                    }
                  /> : null}
              </AnimatePresence>
            </div>
          </div>

          <div className="listen-sound">
            <SpeakerButton
              pulseKey={speakKey}
              onPress={() => {
                speakWord(question.answer.word, WORD_SPEECH_RATE[grade]);
              }}
            />
            <Button
              variant="secondary"
              sound={null}
              className="listen-slow"
              aria-label="천천히 듣기"
              onClick={() => {
                speakWord(question.answer.word, WORD_SLOW_BUTTON_RATE[grade]);
              }}
            >
              <Icon name="turtle" />
              천천히
            </Button>
            <WordSlot word={word} meaning={meaning} reading={reading && !showWord} pulseKey={reading ? speakKey : 0} />
          </div>

          <div
            key={state.index}
            className={`listen-choices listen-choices--${question.choices.length}`}
            role="group"
            aria-label="그림 고르기"
          >
            {question.choices.map((choice, i) => (
              <ChoiceCard
                key={choice.id}
                emoji={choice.emoji ?? ''}
                label={`그림 ${i + 1}`}
                index={i}
                state={choiceState(choice.id)}
                locked={state.phase !== 'asking'}
                onPress={() => {
                  const card = rootRef.current?.querySelectorAll('[data-testid="choice"]')[i];
                  if (card instanceof HTMLElement) choose(choice.id, card);
                }}
              />
            ))}
          </div>
        </div>
      ) : null}

      <p className="sr-only" aria-live="polite" data-testid="listen-live">
        {live}
      </p>

      {confetti && !reduceMotion
        ? createPortal(
            <div key={confetti.key} className="listen-confetti" style={{ left: confetti.x, top: confetti.y }}>
              <ConfettiBurst />
            </div>,
            document.body,
          )
        : null}
      {flights.length > 0
        ? createPortal(
            <>
              {flights.map((f) => (
                <motion.div
                  key={f.id}
                  className="flying-star"
                  data-testid="flying-star"
                  initial={{ x: f.from.x - FLY_SIZE / 2, y: f.from.y - FLY_SIZE / 2, scale: 0 }}
                  animate={{
                    x: [f.from.x - FLY_SIZE / 2, f.from.x - FLY_SIZE / 2, f.to.x - FLY_SIZE / 2],
                    y: [f.from.y - FLY_SIZE / 2, f.from.y - FLY_SIZE / 2 - 32, f.to.y - FLY_SIZE / 2],
                    scale: [0, 1.3, 0.33],
                  }}
                  transition={{ duration: 0.7, delay: f.delay, times: [0, 0.29, 1], ease: [0.65, 0, 0.35, 1] }}
                  onAnimationComplete={() => {
                    if (!f.last) return;
                    setFlights([]);
                    setPendingDot(null);
                    setLandedDot(stateRef.current.index);
                  }}
                >
                  <StarIcon filled size={FLY_SIZE} />
                </motion.div>
              ))}
            </>,
            document.body,
          )
        : null}

      <ConfirmDialog
        open={confirmOpen}
        title="그만할까요?"
        note={tone.quitNote}
        stayLabel="계속하기"
        leaveLabel="그만하기"
        onStay={stay}
        onLeave={onQuit}
      />
    </main>
  );
}

/** Marks the dot a star just landed on so CSS plays its 1→1.5→1 pop (no layout change). */
function LandedDot({ index, root }: { index: number; root: React.RefObject<HTMLElement | null> }) {
  useEffect(() => {
    const dot = root.current?.querySelector(`[data-dot="${index}"]`);
    if (!(dot instanceof HTMLElement)) return undefined;
    dot.dataset.landed = 'true';
    const id = window.setTimeout(() => {
      delete dot.dataset.landed;
    }, 300);
    return () => {
      window.clearTimeout(id);
      delete dot.dataset.landed;
    };
  }, [index, root]);
  return null;
}

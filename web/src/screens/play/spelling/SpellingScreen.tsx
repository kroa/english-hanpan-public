import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../../components/Button';
import { ConfettiBurst } from '../../../components/ConfettiBurst';
import { ConfirmDialog } from '../../../components/ConfirmDialog';
import { Icon } from '../../../components/Icon';
import { IconButton } from '../../../components/IconButton';
import { LetterSlots } from '../../../components/LetterSlots';
import { LetterTiles } from '../../../components/LetterTiles';
import { Mascot, type MascotExpression } from '../../../components/Mascot';
import { ProgressDots, type DotStatus } from '../../../components/ProgressDots';
import { SpeakerButton } from '../../../components/SpeakerButton';
import { SpeechBubble } from '../../../components/SpeechBubble';
import { StarIcon } from '../../../components/StarIcon';
import type { RoundOutcome } from '../../../lib/game/round';
import {
  SPELLING_CONFIG,
  createSpellingState,
  hintsLeft,
  spellingOutcome,
  spellingReducer,
  type SpellingAction,
  type SpellingQuestion,
  type SpellingState,
} from '../../../lib/game/spelling';
import { GAME_TONE } from '../../../lib/gameTone';
import type { Grade, GradeBand } from '../../../lib/grade';
import { WORD_SLOW_BUTTON_RATE, WORD_SPEECH_RATE, needsReadingMode, type SpeechRate } from '../../../lib/speech';
import {
  GLOW_MS,
  HINT_LABEL,
  SPELLING_ADVANCE_MS,
  SPELLING_REVEAL_ADVANCE_MS,
  SPELLING_TONE,
} from '../../../lib/spellingTone';
import { useSound } from '../../../sound/soundContext';
import { useSpeech } from '../../../sound/speechContext';
import './SpellingScreen.css';

const FLY_SIZE = 56;
/** Event-time clock (only called from handlers and timers). */
const nowMs = () => performance.now();
const SKIP_AFTER_MS = 600;
const WRONG_VIEW_MS = 500;
const BUBBLE_MS = 1800;

interface SpellingScreenProps {
  questions: readonly SpellingQuestion[];
  band: GradeBand;
  grade: Grade;
  /** Checked on the start tap (free daily limit). */
  canStart: () => boolean;
  onLimit: () => void;
  /** Called exactly once, when the last question ends. */
  onFinish: (outcome: RoundOutcome) => void;
  /** "그만하기": back home, nothing saved. */
  onQuit: () => void;
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** 철자 퍼즐 (spelling-game.md, spelling-dictation.md 2절). The rules live in lib/game/spelling.ts. */
export function SpellingScreen({ questions, band, grade, canStart, onLimit, onFinish, onQuit }: SpellingScreenProps) {
  const config = SPELLING_CONFIG[grade];
  const tone = SPELLING_TONE[band];
  const quitNote = GAME_TONE[band].quitNote;
  const { play, unlock } = useSound();
  const speech = useSpeech();
  const reduceMotion = useReducedMotion() ?? false;

  const [state, setState] = useState<SpellingState>(() => createSpellingState(questions));
  const stateRef = useRef(state);
  const timerRef = useRef<number | null>(null);
  const skipAfterRef = useRef(0);
  const noSoundShownRef = useRef(false);
  const timeoutsRef = useRef<number[]>([]);
  const rootRef = useRef<HTMLElement>(null);
  const slotsRef = useRef<HTMLDivElement>(null);
  const bubbleId = useRef(0);

  const [bubble, setBubble] = useState<{ text: string; key: number } | null>(null);
  const [mascot, setMascot] = useState<MascotExpression>('default');
  const [jumpKey, setJumpKey] = useState(0);
  const [speakKey, setSpeakKey] = useState(0);
  const [confetti, setConfetti] = useState<{ key: number; x: number; y: number } | null>(null);
  const [flight, setFlight] = useState<{ id: number; from: { x: number; y: number }; to: { x: number; y: number } } | null>(null);
  const [wrongView, setWrongView] = useState<{ tileId: string; key: number } | null>(null);
  // The glow key whose 2 seconds are over (a new hint has a new key and shows again).
  const [glowOver, setGlowOver] = useState<number | null>(null);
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

  const apply = (action: SpellingAction): SpellingState => {
    const next = spellingReducer(stateRef.current, action, config);
    stateRef.current = next;
    setState(next);
    return next;
  };

  const showBubble = (text: string | null) => {
    if (!text) {
      setBubble(null);
      return;
    }
    bubbleId.current += 1;
    const key = bubbleId.current;
    setBubble({ text, key });
    later(() => {
      setBubble((b) => (b?.key === key ? null : b));
    }, BUBBLE_MS);
  };

  // A glow (hint or 3rd miss) shows for 2 seconds.
  const glow = state.glow;
  useEffect(() => {
    if (!glow) return undefined;
    const key = glow.key;
    const id = window.setTimeout(() => {
      setGlowOver(key);
    }, GLOW_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [glow]);

  const speakWord = (word: string, rate: SpeechRate) => {
    setSpeakKey((k) => k + 1);
    void speech.speak(word, rate).then((result) => {
      // No sound: the word is never shown as letters (it would give the answer away); 1~2학년 gets one line.
      if (needsReadingMode(result) && !noSoundShownRef.current) {
        noSoundShownRef.current = true;
        showBubble(tone.noSoundBubble);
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
    setBubble(null);
    setMascot('default');
    setWrongView(null);
    setFlight(null);
    if (next.phase === 'done') {
      const outcome = spellingOutcome(next);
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
    if (question) speakWord(question.answer.word, WORD_SPEECH_RATE[grade]);
  };

  const launchStar = () => {
    const dot = rootRef.current?.querySelector(`[data-dot="${String(stateRef.current.index)}"]`);
    const from = slotsRef.current ? center(slotsRef.current) : null;
    if (reduceMotion || !dot || !from) return;
    setFlight({ id: Date.now(), from, to: center(dot) });
  };

  const onTile = (tileId: string) => {
    const before = stateRef.current;
    const next = apply({ type: 'tile', tileId });
    if (next === before) return;
    const question = next.questions[next.index];
    if (!question) return;

    if (next.lastFeedback === 'correct') {
      play('correct');
      setLive('맞았어요');
      showBubble(null);
      setMascot('cheer');
      setJumpKey((k) => k + 1);
      const c = slotsRef.current ? center(slotsRef.current) : { x: 0, y: 0 };
      setConfetti({ key: Date.now(), x: c.x, y: c.y });
      launchStar();
      speakWord(question.answer.word, WORD_SPEECH_RATE[grade]);
      skipAfterRef.current = nowMs() + SKIP_AFTER_MS;
      scheduleAdvance(SPELLING_ADVANCE_MS);
    } else if (next.lastFeedback === 'reveal') {
      play('retry');
      setLive('정답을 알려줬어요');
      setMascot('default');
      setWrongView(null);
      showBubble(tone.revealBubble);
      speakWord(question.answer.word, 'slow');
      skipAfterRef.current = nowMs() + SKIP_AFTER_MS + 200;
      scheduleAdvance(SPELLING_REVEAL_ADVANCE_MS);
    } else if (next.wrongTaps > before.wrongTaps) {
      play('retry');
      setLive('다시 골라 봐요');
      setMascot('retry');
      showBubble(tone.wrongBubble);
      setWrongView(next.lastWrong);
      later(() => {
        setWrongView((w) => (w?.key === next.lastWrong?.key ? null : w));
        setMascot((m) => (m === 'retry' ? 'default' : m));
      }, WRONG_VIEW_MS);
    } else {
      play('tap');
    }
  };

  const onHint = () => {
    apply({ type: 'hint' });
  };

  const openConfirm = () => {
    clearTimer();
    speech.cancel();
    setConfirmOpen(true);
  };
  const stay = () => {
    setConfirmOpen(false);
    if (stateRef.current.phase === 'feedback') scheduleAdvance(SKIP_AFTER_MS);
  };

  const question = state.questions[state.index];
  const inRound = state.phase === 'asking' || state.phase === 'feedback';
  const dots: DotStatus[] = state.questions.map((_, i) => {
    const result = state.results[i];
    if (result) return result.correct ? 'correct' : 'revealed';
    return i === state.index && inRound ? 'current' : 'todo';
  });
  const placed = question ? state.slots.map((id) => question.tiles.find((t) => t.id === id)?.letter ?? null) : [];
  const usedIds = new Set(state.slots.filter((s): s is string => s !== null));
  const left = hintsLeft(state, config);
  const limited = Number.isFinite(config.hints);
  const feedback = state.phase === 'feedback';
  const glowId = state.glow && glowOver !== state.glow.key ? state.glow.tileId : null;

  return (
    <main
      ref={rootRef}
      className="spelling"
      data-testid="spelling-screen"
      data-phase={state.phase}
      data-band={band}
      data-grade-level={grade}
      onClick={() => {
        if (stateRef.current.phase === 'feedback' && !confirmOpen && nowMs() >= skipAfterRef.current) advance();
      }}
    >
      <div className="spelling-top">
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

      {state.phase === 'ready' ? (
        <div className="spelling-ready">
          <Mascot expression="cheer" size="calc(var(--mascot-game-size) * 1.6)" />
          <Button className="spelling-start" onClick={start} data-testid="start-round">
            <Icon name="play" size={28} />
            시작!
          </Button>
        </div>
      ) : question && inRound ? (
        <div className="spelling-body" key={state.index}>
          <motion.div
            className="spelling-card"
            data-testid="spelling-card"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <span className="spelling-emoji" role="img" aria-label="그림" data-testid="spelling-emoji">
              {question.answer.emoji}
            </span>
            {config.showMeaning ? (
              <motion.p
                className="spelling-meaning"
                data-testid="spelling-meaning"
                animate={state.lastFeedback === 'correct' && !reduceMotion ? { scale: [1, 1.1, 1] } : { scale: 1 }}
                transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1] }}
              >
                {question.answer.meaningKo}
              </motion.p>
            ) : null}
            <div className="spelling-speaker">
              <SpeakerButton
                pulseKey={speakKey}
                onPress={() => {
                  speakWord(question.answer.word, WORD_SPEECH_RATE[grade]);
                }}
              />
            </div>
          </motion.div>

          <div ref={slotsRef} className="spelling-slots">
            <LetterSlots
              letters={question.letters}
              prefilled={question.prefilled}
              placed={placed}
              done={state.lastFeedback === 'correct'}
              revealed={state.lastFeedback === 'reveal'}
            />
          </div>

          <LetterTiles tiles={question.tiles} usedIds={usedIds} glowId={glowId} wrong={wrongView} disabled={feedback} onTile={onTile} />

          <div className="spelling-tools">
            <Button
              variant="secondary"
              sound={null}
              className="spelling-hint"
              data-testid="hint-button"
              aria-disabled={left === 0 || feedback}
              data-left={limited ? left : 'unlimited'}
              onClick={onHint}
            >
              <Icon name="bulb" />
              {HINT_LABEL}
              {limited ? (
                <span className="spelling-hint-dots" data-testid="hint-dots" aria-hidden="true">
                  {Array.from({ length: config.hints }, (_, i) => (
                    <span key={i} className="spelling-hint-dot" data-on={i < left} />
                  ))}
                </span>
              ) : null}
            </Button>
            <Button
              variant="secondary"
              sound={null}
              className="spelling-slow"
              aria-label="천천히 듣기"
              onClick={() => {
                speakWord(question.answer.word, WORD_SLOW_BUTTON_RATE[grade]);
              }}
            >
              <Icon name="turtle" />
              천천히
            </Button>
          </div>

          <div className="spelling-coach">
            <motion.span
              key={`j${String(jumpKey)}`}
              className="spelling-mascot"
              data-testid="spelling-mascot"
              data-expression={mascot}
              initial={false}
              animate={reduceMotion || jumpKey === 0 || mascot !== 'cheer' ? {} : { y: [0, -16, 0] }}
              transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
            >
              <Mascot expression={mascot} size="var(--mascot-game-size)" />
            </motion.span>
            <div className="spelling-bubble-slot">
              <AnimatePresence>
                {bubble ? <SpeechBubble key={bubble.key} text={bubble.text} testId="spelling-bubble" /> : null}
              </AnimatePresence>
            </div>
          </div>
        </div>
      ) : null}

      <p className="sr-only" aria-live="polite" data-testid="spelling-live">
        {live}
      </p>

      {confetti && !reduceMotion
        ? createPortal(
            <div key={confetti.key} className="spelling-confetti" style={{ left: confetti.x, top: confetti.y }}>
              <ConfettiBurst count={tone.confetti} radius={90} />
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

      <ConfirmDialog
        open={confirmOpen}
        title="그만할까요?"
        note={quitNote}
        stayLabel="계속하기"
        leaveLabel="그만하기"
        onStay={stay}
        onLeave={onQuit}
      />
    </main>
  );
}

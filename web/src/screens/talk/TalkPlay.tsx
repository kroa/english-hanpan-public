import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import type { ChoiceState } from '../../components/ChoiceCard';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { ConfirmDialog } from '../../components/ConfirmDialog';
import { Icon } from '../../components/Icon';
import { IconButton } from '../../components/IconButton';
import { Mascot, type MascotExpression } from '../../components/Mascot';
import { ProgressDots, type DotStatus } from '../../components/ProgressDots';
import { SpeakerButton } from '../../components/SpeakerButton';
import { SpeechBubble } from '../../components/SpeechBubble';
import { TalkChoice } from '../../components/TalkChoice';
import type { AnswerChoice, TalkLine, TalkScene, TalkTurn } from '../../data/talkSchema';
import type { GradeBand } from '../../lib/grade';
import type { RecorderDeps } from '../../lib/recorder';
import type { Rng } from '../../lib/random';
import { DEFAULT_SPEECH_RATE, SLOW_BUTTON_RATE, type SpeechRate } from '../../lib/speech';
import {
  answerChoices,
  createTalkState,
  currentTurn,
  findTurn,
  longestPathTurns,
  movingChoice,
  practiceLine,
  shownChoices,
  talkOutcome,
  talkReducer,
  type TalkAction,
  type TalkOutcome,
  type TalkState,
} from '../../lib/talk/scene';
import { nicknameInitial } from '../../lib/talk/nicknameInitial';
import { TALK_TONE } from '../../lib/talkTone';
import { voiceTone } from '../../lib/voiceTone';
import { useSound } from '../../sound/soundContext';
import { useSpeech } from '../../sound/speechContext';
import { useVoicePractice } from '../../sound/useVoicePractice';
import './TalkPlay.css';
import { ChatRow, KidAvatar, KidBubble, MongleAvatar, PastBubble, TypingBubble } from './ChatRows';
import { MicHelpSheet } from './MicHelpSheet';
import { SceneStrip } from './SceneStrip';
import { VoiceGuideSheet } from './VoiceGuideSheet';
import { VoicePanel } from './VoicePanel';

const nowMs = () => performance.now();
/** conversation-screens.md 3-3 timings. */
const MOVE_MS = 160;
const REPLY_MS = 400;
const SKIP_AFTER_CORRECT_MS = 600;
const SKIP_AFTER_REVEAL_MS = 800;
const REVEAL_DELAY_MS = 400;
const REVEAL_HOLD_MS = 1200;
const HINT_MS = 2000;
const PRACTICE_DONE_MS = 600;
const IDLE_NUDGE_MS = 8000;

interface TalkPlayProps {
  scene: TalkScene;
  band: GradeBand;
  rng: Rng;
  /** Called exactly once, when the last practice line ends. */
  onFinish: (outcome: TalkOutcome) => void;
  /** "그만하기" (or back on the intro): home, nothing saved. */
  onQuit: () => void;
  /** Microphone dependencies for 따라 말하기 녹음 (ADR 0011). undefined = the real browser; tests inject fakes. */
  recorderDeps?: RecorderDeps | null;
  /** Only its first letter is shown, on the child's side of the chat. */
  nickname?: string;
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** 몽글과 상황 대화 (T69, conversation-screens.md 2~4절). Rules live in lib/talk/scene.ts. */
export function TalkPlay({ scene, band, rng, onFinish, onQuit, recorderDeps, nickname }: TalkPlayProps) {
  const tone = TALK_TONE[band];
  const { play, unlock } = useSound();
  const speech = useSpeech();
  const reduceMotion = useReducedMotion() ?? false;
  const voice = useVoicePractice(recorderDeps);
  const vtone = voiceTone(band);

  const [state, setState] = useState<TalkState>(() => createTalkState(scene, rng));
  const stateRef = useRef(state);
  /** Bumped on every turn, feedback and practice line: stale timers and speech results check it. */
  const tokenRef = useRef(0);
  const timeoutsRef = useRef<number[]>([]);
  const advanceRef = useRef<number | null>(null);
  const skipAfterRef = useRef(0);
  const confirmRef = useRef(false);
  const practiceBusyRef = useRef(false);
  const rootRef = useRef<HTMLElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const hintId = useRef(0);
  const burstId = useRef(0);

  const [choicesShown, setChoicesShown] = useState(false);
  const [mongleLine, setMongleLine] = useState<TalkLine | null>(null);
  const [bubbleKey, setBubbleKey] = useState(0);
  const [myLine, setMyLine] = useState<TalkLine | null>(null);
  const [movedId, setMovedId] = useState<string | null>(null);
  const [hint, setHint] = useState<{ text: string; key: number } | null>(null);
  const [mascot, setMascot] = useState<MascotExpression>('cheer');
  const [talking, setTalking] = useState(false);
  const [jumpKey, setJumpKey] = useState(0);
  const [nudgeKey, setNudgeKey] = useState(0);
  const [speakKey, setSpeakKey] = useState(0);
  const [idleKey, setIdleKey] = useState(0);
  const [meaningOn, setMeaningOn] = useState(false);
  const [practiceDone, setPracticeDone] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const [confetti, setConfetti] = useState<{ key: number; x: number; y: number } | null>(null);
  const [live, setLive] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** 권한 직전 안내: once per round, after "말해 볼래요" (정책 결정 3). */
  const [guideSeen, setGuideSeen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  /** "했어요" pops once after my voice first finishes on a line (5절). */
  const [prevVoice, setPrevVoice] = useState(voice.state);
  /** The practice line on which my voice finished once (unlocks "했어요" there). */
  const [recordedLine, setRecordedLine] = useState<number | null>(null);
  /** "했어요" tapped before recording: bumps to hop the record button + show the one-line note. */
  const [lockNudge, setLockNudge] = useState(0);
  const [doneNudge, setDoneNudge] = useState<{ key: number; line: number } | null>(null);

  const later = useCallback((fn: () => void, ms: number) => {
    const id = window.setTimeout(fn, ms);
    timeoutsRef.current.push(id);
  }, []);

  useEffect(
    () => () => {
      for (const id of timeoutsRef.current) window.clearTimeout(id);
      if (advanceRef.current !== null) window.clearTimeout(advanceRef.current);
      speech.cancel();
    },
    // unmount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // A fresh talk listens again; reading mode returns only if speech fails again.
  const { resetReadingMode } = speech;
  useEffect(() => {
    resetReadingMode();
  }, [resetReadingMode]);

  // 8s without a tap: Mongle's bubble beckons once (no sound, no words).
  useEffect(() => {
    if (state.phase !== 'turn' || !choicesShown) return undefined;
    const id = window.setTimeout(() => {
      setIdleKey((k) => k + 1);
    }, IDLE_NUDGE_MS);
    return () => {
      window.clearTimeout(id);
    };
  }, [state.phase, state.turnId, state.attempts, choicesShown]);

  const apply = (action: TalkAction): TalkState => {
    const next = talkReducer(stateRef.current, action);
    stateRef.current = next;
    setState(next);
    return next;
  };
  const newToken = () => {
    tokenRef.current += 1;
    return tokenRef.current;
  };
  const isLive = (token: number) => tokenRef.current === token && !confirmRef.current;

  const say = (text: string, rate: SpeechRate) => {
    // One sound at a time (ADR 0011 6절): my voice stops before Mongle speaks (through createSpeaker).
    voice.pauseMine();
    setSpeakKey((k) => k + 1);
    return speech.speak(text, rate);
  };

  const showHint = (text: string) => {
    hintId.current += 1;
    const key = hintId.current;
    setHint({ text, key });
    later(() => {
      setHint((h) => (h?.key === key ? null : h));
    }, HINT_MS);
  };

  const burstAt = (el: Element | null | undefined) => {
    if (!el || reduceMotion) return;
    const c = center(el);
    burstId.current += 1;
    setConfetti({ key: burstId.current, ...c });
  };

  const clearAdvance = () => {
    if (advanceRef.current !== null) window.clearTimeout(advanceRef.current);
    advanceRef.current = null;
  };

  /** Mongle says a line; the mascot keeps the speaking beat until the sound ends (or fails). */
  const mongleSays = (line: TalkLine, token: number, after: () => void) => {
    setMongleLine(line);
    setBubbleKey((k) => k + 1);
    setTalking(true);
    void say(line.en, DEFAULT_SPEECH_RATE[band]).then(() => {
      if (tokenRef.current !== token) return;
      setTalking(false);
      after();
    });
  };

  const enterTurn = (next: TalkState) => {
    const turn = currentTurn(next);
    if (!turn) return;
    const token = newToken();
    setChoicesShown(speech.readingMode);
    setMyLine(null);
    setMovedId(null);
    setHint(null);
    setMascot('default');
    // Inside the start tap for the first turn: iOS only starts speech from a user gesture.
    mongleSays(turn.mongle, token, () => {
      setChoicesShown(true);
    });
  };

  const enterPractice = (next: TalkState) => {
    const line = practiceLine(next, next.practiceIndex);
    voice.dispose();
    setGuideOpen(false);
    newToken();
    practiceBusyRef.current = false;
    setPracticeDone(false);
    setHint(null);
    setMyLine(null);
    setMascot('default');
    setTalking(false);
    if (line) void say(line.en, DEFAULT_SPEECH_RATE[band]);
  };

  const finishIfDone = (next: TalkState) => {
    if (next.phase !== 'done') return false;
    const outcome = talkOutcome(next);
    if (outcome) onFinish(outcome);
    return true;
  };

  const advance = () => {
    clearAdvance();
    if (stateRef.current.phase !== 'feedback') return;
    speech.cancel();
    const next = apply({ type: 'next' });
    if (finishIfDone(next)) return;
    if (next.phase === 'turn') enterTurn(next);
    else enterPractice(next);
  };

  const scheduleAdvance = (ms: number) => {
    clearAdvance();
    if (confirmRef.current) return;
    advanceRef.current = window.setTimeout(advance, ms);
  };

  /** After a right answer (or the reveal): my line moves up, Mongle replies, then the next turn. */
  const replyFlow = (token: number, choiceId: string, line: TalkLine, reply: TalkLine, delays: { move: number; reply: number }) => {
    later(() => {
      if (!isLive(token)) return;
      setMovedId(choiceId);
      setMyLine(line);
      setHint(null);
    }, delays.move);
    later(() => {
      if (!isLive(token)) return;
      mongleSays(reply, token, () => {
        scheduleAdvance(tone.advanceMs);
      });
    }, delays.reply);
  };

  const start = () => {
    unlock();
    const next = apply({ type: 'start' });
    if (next.phase === 'turn') enterTurn(next);
  };

  const choose = (choiceId: string) => {
    const before = stateRef.current;
    const next = apply({ type: 'choose', choiceId });
    if (next === before) return;
    const turn = currentTurn(next);
    if (!turn) return;
    const card = rootRef.current?.querySelector(`[data-choice-id="${choiceId}"]`);

    if (next.lastFeedback === 'correct') {
      const token = newToken();
      const moved = movingChoice(next);
      play('correct');
      setLive('맞았어요');
      setHint(null);
      later(() => {
        if (!isLive(token)) return;
        setMascot('happy');
        setJumpKey((k) => k + 1);
        burstAt(card);
      }, MOVE_MS);
      if (moved) replyFlow(token, moved.id, moved.line, moved.reply, { move: MOVE_MS, reply: REPLY_MS });
      skipAfterRef.current = nowMs() + SKIP_AFTER_CORRECT_MS;
    } else if (next.lastFeedback === 'retry') {
      play('retry');
      setLive('다시 골라 봐요');
      setMascot('cheer');
      setNudgeKey((k) => k + 1);
      showHint(tone.retryBubble);
      // the question once more, as a hint (choices stay)
      void say(turn.mongle.en, DEFAULT_SPEECH_RATE[band]);
    } else {
      const token = newToken();
      const moved = movingChoice(next);
      play('retry');
      setLive('정답을 알려줬어요');
      setMascot('default');
      setHint(null);
      setTalking(false);
      later(() => {
        if (!isLive(token) || !moved) return;
        showHint(tone.revealBubble);
        void say(moved.line.en, SLOW_BUTTON_RATE[band]).then(() => {
          if (tokenRef.current !== token) return;
          replyFlow(token, moved.id, moved.line, moved.reply, { move: REVEAL_HOLD_MS, reply: REVEAL_HOLD_MS + REPLY_MS - MOVE_MS });
        });
      }, REVEAL_DELAY_MS);
      skipAfterRef.current = nowMs() + SKIP_AFTER_REVEAL_MS;
    }
  };

  const practiceAction = (type: 'practiced' | 'skip') => {
    if (practiceBusyRef.current || stateRef.current.phase !== 'practice') return;
    practiceBusyRef.current = true;
    // "했어요"/"건너뛰기" (and the round's end after the last line) free the recording first.
    voice.dispose();
    setGuideOpen(false);
    const step = () => {
      const next = apply({ type });
      if (!finishIfDone(next)) enterPractice(next);
    };
    if (type === 'skip') {
      speech.cancel();
      step();
      return;
    }
    const token = newToken();
    play('correct');
    setPracticeDone(true);
    setPopKey((k) => k + 1);
    setMascot('happy');
    setJumpKey((k) => k + 1);
    burstAt(rootRef.current?.querySelector('[data-testid="practice-line"]'));
    later(() => {
      if (tokenRef.current === token) step();
    }, PRACTICE_DONE_MS);
  };

  const openConfirm = () => {
    clearAdvance();
    speech.cancel();
    voice.dispose();
    setGuideOpen(false);
    confirmRef.current = true;
    setTalking(false);
    setConfirmOpen(true);
  };
  const stay = () => {
    confirmRef.current = false;
    setConfirmOpen(false);
    const s = stateRef.current;
    if (s.phase === 'feedback') scheduleAdvance(SKIP_AFTER_CORRECT_MS);
    if (s.phase === 'turn') setChoicesShown(true);
    if (s.phase === 'practice') practiceBusyRef.current = false;
  };

  const turn = currentTurn(state);
  const reading = speech.readingMode;
  const showKo = !tone.noKorean && (meaningOn || reading);
  const ko = (line: TalkLine | null | undefined) => (showKo && line ? line.ko : null);

  // Dots: the longest path + 1 for practice (정책 결정: 최장 경로 기준, unused dots stay as they are).
  const turnDots = longestPathTurns(scene);
  const dots: DotStatus[] = Array.from({ length: turnDots + 1 }, (_, i) => {
    if (i === turnDots) {
      if (state.phase === 'practice') return practiceDone && state.practiceIndex === scene.practice.length - 1 ? 'correct' : 'current';
      return state.phase === 'done' ? 'correct' : 'todo';
    }
    const entry = state.path[i];
    if (entry) return entry.firstTry ? 'correct' : 'revealed';
    return i === state.path.length && state.phase === 'turn' ? 'current' : 'todo';
  });
  const currentDot = state.phase === 'practice' ? turnDots : Math.min(state.path.length, turnDots);

  // Chat view (T120): finished turns stack up as history; the live turn is [question] [my line] [reply].
  const initial = nicknameInitial(nickname);
  const pastTurns: { turn: TalkTurn; choice: AnswerChoice }[] = state.path.flatMap((e) => {
    if (e.turnId === state.turnId) return [];
    const t = findTurn(scene, e.turnId);
    const choice = t ? answerChoices(t).find((c) => c.id === e.chosenId) : undefined;
    return t && choice ? [{ turn: t, choice }] : [];
  });
  const reply = turn && myLine && mongleLine && mongleLine !== turn.mongle ? mongleLine : null;
  const doneDots = dots.filter((d) => d === 'correct' || d === 'revealed').length;
  const starsSoFar = state.path.filter((p) => p.firstTry).length;

  // Keep the newest message in view as the chat grows.
  const chatTick = `${state.turnId}|${myLine ? 1 : 0}|${reply ? 1 : 0}|${hint ? 1 : 0}`;
  useEffect(() => {
    const el = chatRef.current;
    if (!el) return;
    if (typeof el.scrollTo === 'function') el.scrollTo({ top: el.scrollHeight, behavior: reduceMotion ? 'auto' : 'smooth' });
    else el.scrollTop = el.scrollHeight;
  }, [chatTick, reduceMotion]);

  const moving = movingChoice(state);
  const choiceState = (id: string): ChoiceState => {
    if (state.wrongChoiceIds.includes(id)) return 'wrong';
    if (state.phase === 'feedback') {
      if (id === moving?.id) return state.lastFeedback === 'reveal' ? 'reveal' : 'correct';
      return 'faded';
    }
    return 'idle';
  };

  const replay = (rate: SpeechRate) => {
    const line = mongleLine ?? turn?.mongle;
    if (line) void say(line.en, rate);
  };

  const jumpAnimate =
    reduceMotion || jumpKey === 0 || mascot !== 'happy'
      ? nudgeKey > 0 && state.lastFeedback === 'retry' && !reduceMotion
        ? { y: [0, -4, 0] }
        : {}
      : { y: [0, tone.jumpY, 0] };

  /** The tappable Mongle bubble (replays the line): the one live bubble carries the test ids. */
  const liveBubble = (line: TalkLine) => (
    <motion.button
      type="button"
      key={`b${bubbleKey}`}
      className="talk-bubble"
      data-testid="mongle-bubble"
      // The sentence itself is the name (axe label-content-name-mismatch); the action is a description.
      aria-description="몽글이 말 다시 듣기"
      data-idle={idleKey}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.8 }}
      animate={{ opacity: 1, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1] }}
      onClick={(e) => {
        e.stopPropagation();
        replay(DEFAULT_SPEECH_RATE[band]);
      }}
    >
      <span key={`i${idleKey}`} className={`talk-bubble-inner${idleKey > 0 ? ' talk-bubble-inner--nudge' : ''}`}>
        {speakKey > 0 ? <span key={speakKey} className="talk-bubble-ring" aria-hidden="true" /> : null}
        <span className="talk-bubble-en" lang="en" data-testid="mongle-line">
          {line.en}
        </span>
        {ko(line) ? <span className="talk-bubble-ko">{ko(line)}</span> : null}
      </span>
    </motion.button>
  );

  const mascotView = (
    <motion.span
      key={`m${jumpKey}-${nudgeKey}`}
      className="talk-mascot"
      data-testid="talk-mascot"
      data-expression={mascot}
      data-talking={talking ? 'true' : undefined}
      initial={false}
      animate={jumpAnimate}
      transition={{ duration: mascot === 'happy' ? 0.5 : 0.16, ease: [0.34, 1.56, 0.64, 1] }}
    >
      <span className="talk-mascot-beat">
        <Mascot expression={mascot} size="var(--mascot-game-size)" />
      </span>
    </motion.span>
  );

  const practiceIndex = state.practiceIndex;
  const currentPractice = state.phase === 'practice' ? practiceLine(state, practiceIndex) : null;

  // Adjusting state while rendering (no effect): my voice ended → "했어요" pops once per line.
  if (prevVoice !== voice.state) {
    setPrevVoice(voice.state);
    if (voice.state === 'recorded' || voice.state === 'playingMine') setRecordedLine(practiceIndex);
    if (prevVoice === 'playingMine' && voice.state === 'recorded' && doneNudge?.line !== practiceIndex) {
      setDoneNudge({ key: (doneNudge?.key ?? 0) + 1, line: practiceIndex });
    }
  }
  /**
   * "했어요" waits for one finished recording on this line, but only while the microphone can still be used.
   * Unsupported, switched off, denied or failed twice (unavailable) all keep the old "했어요 right away" flow.
   */
  const doneLocked = voice.available && voice.state !== 'unavailable' && recordedLine !== practiceIndex;
  /** The microphone is open or being asked for: Mongle's buttons wait, no effect sounds (4-2). */
  const micBusy = voice.state === 'recording' || voice.state === 'requesting';
  const record = () => {
    if (guideSeen) voice.start();
    else setGuideOpen(true);
  };
  const guideYes = () => {
    setGuideSeen(true);
    setGuideOpen(false);
    // Inside the tap: the permission prompt may only follow a user gesture.
    voice.start();
  };
  const helpClose = () => {
    setHelpOpen(false);
    voice.recover();
  };
  const guideNo = useCallback(() => {
    setGuideOpen(false);
  }, []);

  return (
    <main
      ref={rootRef}
      className="talk"
      data-testid="talk-screen"
      data-phase={state.phase}
      data-feedback={state.lastFeedback ?? undefined}
      data-turn={state.phase === 'turn' || state.phase === 'feedback' ? state.turnId : undefined}
      data-choices={choicesShown ? 'shown' : 'hidden'}
      data-reading={reading ? 'true' : 'false'}
      onClick={() => {
        if (stateRef.current.phase === 'feedback' && !confirmRef.current && nowMs() >= skipAfterRef.current) advance();
      }}
    >
      <div className="talk-top">
        <IconButton
          icon="back"
          aria-label="나가기"
          sound={micBusy ? null : 'tap'}
          onClick={(e) => {
            e.stopPropagation();
            if (stateRef.current.phase === 'intro') onQuit();
            else openConfirm();
          }}
        />
        {state.phase === 'intro' ? <span /> : <ProgressDots statuses={dots} current={currentDot} noun="대화" />}
        <span aria-hidden="true" />
      </div>

      {state.phase === 'intro' ? (
        <div className="talk-intro">
          <motion.span className="talk-intro-icon" aria-hidden="true" data-entrance {...rise(0)}>
            {scene.icon}
          </motion.span>
          <motion.span className="talk-intro-mascot" data-entrance {...rise(1)}>
            <Mascot expression="cheer" size="calc(var(--mascot-game-size) * 1.6)" />
          </motion.span>
          <motion.h1 className="talk-intro-title" data-entrance {...rise(2)} data-testid="talk-title">
            {tone.titleEnOnly ? (
              <span className="talk-intro-en-only" lang="en">
                {scene.titleEn}
              </span>
            ) : (
              <>
                {scene.titleKo}
                <span className="talk-intro-en" lang="en">
                  {scene.titleEn}
                </span>
              </>
            )}
          </motion.h1>
          <motion.div data-entrance {...rise(3)}>
            <Button className="talk-start" onClick={start} data-testid="talk-start">
              <Icon name="play" size={28} />
              시작!
            </Button>
          </motion.div>
        </div>
      ) : null}

      {turn ? (
        <div className="talk-body">
          <SceneStrip topic={scene.topic} />

          <div className="talk-chat" ref={chatRef} data-testid="talk-chat">
            {pastTurns.map((p) => (
              <div key={p.turn.id} className="talk-turn">
                <ChatRow key="q" side="mongle">
                  <MongleAvatar />
                  <PastBubble en={p.turn.mongle.en} ko={ko(p.turn.mongle)} />
                </ChatRow>
                <div key="a" className="talk-answer-slot">
                  <ChatRow side="kid">
                    <KidBubble en={p.choice.line.en} ko={ko(p.choice.line)} />
                    <KidAvatar initial={initial} />
                  </ChatRow>
                </div>
                <ChatRow key="r" side="mongle">
                  <MongleAvatar expression="happy" />
                  <PastBubble en={p.choice.reply.en} ko={ko(p.choice.reply)} />
                </ChatRow>
              </div>
            ))}
            <div key={turn.id} className="talk-turn">
              <ChatRow key="q" side="mongle">
                <MongleAvatar>{reply ? null : mascotView}</MongleAvatar>
                {reply ? <PastBubble en={turn.mongle.en} ko={ko(turn.mongle)} /> : liveBubble(turn.mongle)}
              </ChatRow>
              <div key="a" className="talk-answer-slot" data-testid="answer-slot">
                <AnimatePresence>{hint && !myLine ? <SpeechBubble key={`h${hint.key}`} text={hint.text} testId="talk-hint" /> : null}</AnimatePresence>
                {myLine ? (
                  <ChatRow side="kid">
                    <KidBubble en={myLine.en} ko={ko(myLine)} testId="my-bubble" />
                    <KidAvatar initial={initial} />
                  </ChatRow>
                ) : null}
              </div>
              {myLine && !reply ? (
                <ChatRow key="t" side="mongle">
                  <MongleAvatar expression="think" />
                  <TypingBubble />
                </ChatRow>
              ) : null}
              {reply ? (
                <ChatRow key="r" side="mongle">
                  <MongleAvatar>{mascotView}</MongleAvatar>
                  {liveBubble(reply)}
                </ChatRow>
              ) : null}
            </div>
          </div>

          <div className="talk-dock">
            <div className="talk-progress" aria-hidden="true" data-testid="talk-progress">
              <div className="talk-progress-label">
                <span>
                  {currentDot + 1} / {dots.length}
                </span>
                <span>말하기 별 {starsSoFar}개</span>
              </div>
              <div className="talk-progress-track">
                <span className="talk-progress-fill" style={{ '--p': doneDots / dots.length } as CSSProperties} />
              </div>
            </div>

            <div className={`talk-listen${tone.iconOnlyListen ? ' talk-listen--icons' : ''}`}>
              {tone.iconOnlyListen ? (
                <>
                  <IconButton
                    icon="sound"
                    shape="circle"
                    aria-label="다시 듣기"
                    sound={null}
                    data-testid="listen-again"
                    onClick={(e) => {
                      e.stopPropagation();
                      replay(DEFAULT_SPEECH_RATE[band]);
                    }}
                  />
                  <IconButton
                    icon="turtle"
                    shape="circle"
                    aria-label="천천히 듣기"
                    sound={null}
                    data-testid="listen-slow"
                    onClick={(e) => {
                      e.stopPropagation();
                      replay(SLOW_BUTTON_RATE[band]);
                    }}
                  />
                </>
              ) : (
                <>
                  <Button
                    variant="secondary"
                    sound={null}
                    data-testid="listen-again"
                    onClick={(e) => {
                      e.stopPropagation();
                      replay(DEFAULT_SPEECH_RATE[band]);
                    }}
                  >
                    <Icon name="sound" />
                    다시
                  </Button>
                  <Button
                    variant="secondary"
                    sound={null}
                    aria-label="천천히 듣기"
                    data-testid="listen-slow"
                    onClick={(e) => {
                      e.stopPropagation();
                      replay(SLOW_BUTTON_RATE[band]);
                    }}
                  >
                    <Icon name="turtle" />
                    천천히
                  </Button>
                  <Button
                    variant="secondary"
                    className={showKo ? 'talk-meaning-on' : undefined}
                    aria-pressed={showKo}
                    data-testid="meaning-toggle"
                    onClick={(e) => {
                      e.stopPropagation();
                      setMeaningOn((on) => !on);
                    }}
                  >
                    <Icon name="bulb" />뜻
                  </Button>
                </>
              )}
            </div>

            <div className="talk-choices" role="group" aria-label="대답 고르기" key={state.turnId}>
              {choicesShown
                ? shownChoices(state).map((c, i) => (
                    <div key={c.id} className="talk-choice-slot" data-choice-id={c.id}>
                      <TalkChoice
                        text={c.line.en}
                        meaning={ko(c.line)}
                        emoji={c.line.emoji}
                        state={choiceState(c.id)}
                        index={i}
                        locked={state.phase !== 'turn'}
                        moved={movedId === c.id}
                        onPress={() => {
                          choose(c.id);
                        }}
                      />
                    </div>
                  ))
                : null}
            </div>
          </div>
        </div>
      ) : null}

      {state.phase === 'practice' && currentPractice ? (
        <div className="talk-practice" data-testid="practice" data-index={practiceIndex}>
          <p className="talk-practice-label">{tone.practiceLabel}</p>
          <motion.div
            key={`p${practiceIndex}`}
            className="talk-practice-line-wrap"
            initial={reduceMotion ? false : { opacity: 0, x: 24 }}
            animate={{ opacity: 1, x: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            <div key={`pop${popKey}`} className={`talk-practice-line${popKey > 0 && practiceDone ? ' talk-practice-line--pop' : ''}`} data-testid="practice-line">
              {tone.noKorean && currentPractice.emoji ? (
                <span className="talk-practice-emoji" aria-hidden="true">
                  {currentPractice.emoji}
                </span>
              ) : null}
              <span className="talk-practice-en" lang="en">
                {currentPractice.en}
              </span>
              {!tone.noKorean ? <span className="talk-practice-ko">{currentPractice.ko}</span> : null}
            </div>
          </motion.div>
          <div className="talk-practice-sound">
            {mascotView}
            <SpeakerButton
              pulseKey={speakKey}
              label="표현 듣기"
              disabled={micBusy}
              onPress={() => {
                void say(currentPractice.en, DEFAULT_SPEECH_RATE[band]);
              }}
            />
            <IconButton
              icon="turtle"
              aria-label="천천히 듣기"
              sound={null}
              disabled={micBusy}
              onClick={() => {
                void say(currentPractice.en, SLOW_BUTTON_RATE[band]);
              }}
            />
          </div>
          {voice.available ? (
            <VoicePanel
              tone={vtone}
              state={voice.state}
              failure={voice.failure}
              reduceMotion={reduceMotion}
              nudgeKey={lockNudge}
              onRecord={record}
              onStop={voice.stop}
              onPlayMine={() => {
                if (voice.state === 'playingMine') voice.pauseMine();
                voice.playMine();
              }}
              onRetry={voice.start}
              onHelp={() => {
                setHelpOpen(true);
              }}
            />
          ) : null}
          {doneLocked && lockNudge > 0 && vtone.lockNote ? (
            <p key={lockNudge} className="talk-lock-note" data-testid="practice-lock-note" role="status">
              {vtone.lockNote}
            </p>
          ) : null}
          <div className="talk-practice-actions">
            <Button
              key={`done${doneNudge?.key ?? 0}`}
              className={`talk-practice-done${doneNudge && doneNudge.line === practiceIndex ? ' talk-practice-done--nudge' : ''}`}
              sound={null}
              data-testid="practice-done"
              aria-disabled={doneLocked ? 'true' : undefined}
              data-locked={doneLocked ? 'true' : undefined}
              onClick={() => {
                if (doneLocked) {
                  setLockNudge((k) => k + 1);
                  return;
                }
                practiceAction('practiced');
              }}
            >
              <Icon name="check" />
              {tone.practiceDone}
            </Button>
            <Button variant="secondary" sound={micBusy ? null : 'tap'} data-testid="practice-skip" onClick={() => {
                practiceAction('skip');
              }}
            >
              건너뛰기
            </Button>
          </div>
        </div>
      ) : null}

      <p className="sr-only" aria-live="polite" data-testid="talk-live">
        {live}
      </p>

      {confetti && !reduceMotion
        ? createPortal(
            <div key={confetti.key} className="talk-confetti" style={{ left: confetti.x, top: confetti.y }}>
              <ConfettiBurst count={tone.answerConfetti} radius={80} />
            </div>,
            document.body,
          )
        : null}

      <MicHelpSheet open={helpOpen} reduceMotion={reduceMotion} onClose={helpClose} />
      <VoiceGuideSheet open={guideOpen} tone={vtone} reduceMotion={reduceMotion} onYes={guideYes} onNo={guideNo} />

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

function rise(i: number) {
  return {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] as const, delay: i * 0.08 },
  };
}

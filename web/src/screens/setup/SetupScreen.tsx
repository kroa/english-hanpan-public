import { motion, useAnimate, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState, type SyntheticEvent } from 'react';
import { Button } from '../../components/Button';
import { ConfettiBurst } from '../../components/ConfettiBurst';
import { Mascot } from '../../components/Mascot';
import { gradeToBand, type Grade } from '../../lib/grade';
import {
  BOUNCE_TIMING,
  RISE_IN,
  RISE_IN_TIMING,
  SETUP_SHAKE_TIMING,
  SETUP_SHAKE_X,
  STAGGER_S,
  WAKE_SCALE,
  WELCOME_HOLD_MS,
  WELCOME_JUMP_TIMING,
  WELCOME_JUMP_Y,
} from '../../lib/motion';
import {
  createProfile,
  nicknameLength,
  NICKNAME_MAX,
  normalizeNickname,
  setupProblems,
  SETUP_PROBLEM_TEXT,
  type Profile,
} from '../../lib/profile';
import { useSound } from '../../sound/soundContext';
import { browserPinCrypto, createPinRecord } from '../../lib/parentPin';
import { kstDay } from '../../lib/time';
import { useAppStore } from '../dataContext';
import { PinSetup } from '../parent/PinSetup';
import { useProfile } from '../profileContext';
import { GradePicker } from './GradePicker';
import './SetupScreen.css';

/** Hard cap on typing so the field stays sane; 9+ characters are still shown and explained (A3). */
const INPUT_CAP = 20;

function newId(): string {
  return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/** First-run setup (T4): nickname + grade, nothing else. Shown only while no profile is saved. */
export function SetupScreen({ onGradePreview }: { onGradePreview: (grade: Grade) => void }) {
  const { persistProfile, enterProfile } = useProfile();
  const { play } = useSound();
  const store = useAppStore();
  const reduceMotion = useReducedMotion() ?? false;
  const [nickname, setNickname] = useState('');
  const [grade, setGrade] = useState<Grade | null>(null);
  const [touched, setTouched] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const [welcome, setWelcome] = useState<Profile | null>(null);
  /** The profile is ready; the parent password step (명세 3-2) comes last, then it is saved. */
  const [pinStep, setPinStep] = useState<Profile | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [pinError, setPinError] = useState<string | null>(null);
  const [cardScope, animateCard] = useAnimate<HTMLDivElement>();
  const [mascotScope, animateMascot] = useAnimate<HTMLDivElement>();
  const ids = { nickname: useId(), hint: useId(), problems: useId(), gradeLabel: useId() };
  const typedOnce = useRef(false);

  const problems = setupProblems(nickname, grade);
  const ready = problems.length === 0;
  const visible = problems.filter((p) =>
    p === 'nickname_too_long' ? true : p === 'nickname_empty' ? touched || attempted : attempted,
  );
  const length = nicknameLength(normalizeNickname(nickname));

  // Mascot nods once per typed character.
  useEffect(() => {
    if (!typedOnce.current || reduceMotion) return;
    void animateMascot(mascotScope.current, { y: [0, -3, 0] }, { duration: 0.16 });
  }, [nickname, reduceMotion, animateMascot, mascotScope]);

  // Welcome: hold briefly, then make the profile current (the router goes home).
  useEffect(() => {
    if (!welcome) return undefined;
    const timer = window.setTimeout(() => {
      enterProfile(welcome);
    }, WELCOME_HOLD_MS);
    return () => {
      window.clearTimeout(timer);
    };
  }, [welcome, enterProfile]);

  const submit = () => {
    if (welcome) return;
    if (!ready || grade === null) {
      setAttempted(true);
      if (!reduceMotion) {
        void animateCard(cardScope.current, { x: SETUP_SHAKE_X }, SETUP_SHAKE_TIMING);
      }
      return;
    }
    const profile = createProfile({ nickname, grade, now: new Date(), id: newId() });
    if (!profile) return;
    // Without Web Crypto (not a secure page) no password can be made; the parent corner explains that when it is opened.
    if (browserPinCrypto()) {
      setPinStep(profile);
      return;
    }
    finish(profile);
  };

  const finish = (profile: Profile) => {
    persistProfile(profile); // falls back to memory when the device cannot store it
    play('celebrate');
    setWelcome(profile);
  };

  const savePin = async (pin: string) => {
    const crypto = browserPinCrypto();
    if (!pinStep || !crypto || pinBusy) return;
    setPinBusy(true);
    setPinError(null);
    try {
      const record = await createPinRecord(pin, kstDay(new Date()), crypto);
      store.saveParent({ pin: record });
      finish(pinStep);
    } catch {
      setPinError('비밀번호를 만들지 못했어요. 다시 해 볼까요?');
    }
    setPinBusy(false);
  };

  const onSubmit = (event: SyntheticEvent) => {
    event.preventDefault();
    submit();
  };

  const rise = (i: number) => ({ ...RISE_IN, transition: { ...RISE_IN_TIMING, delay: i * STAGGER_S } });
  const expression = welcome ? 'cheer' : visible.length > 0 ? 'default' : 'happy';

  return (
    <main className="setup" data-testid="setup-screen">
      <h1 className="sr-only">처음 설정</h1>
      <motion.div className="setup-hello" data-entrance {...rise(0)}>
        <motion.div
          ref={mascotScope}
          className="setup-mascot"
          animate={welcome && !reduceMotion ? { y: WELCOME_JUMP_Y } : {}}
          transition={WELCOME_JUMP_TIMING}
        >
          {/* Keyed by mood group: the fixed-size box swaps size instantly, the pop is transform-only (1<->2: no change). */}
          <motion.div
            key={grade === null ? 'none' : gradeToBand(grade)}
            initial={grade && !reduceMotion ? { scale: 0.85 } : false}
            animate={{ scale: 1 }}
            transition={BOUNCE_TIMING}
          >
            <Mascot expression={expression} size="var(--mascot-home-size)" />
          </motion.div>
          {welcome && <ConfettiBurst />}
        </motion.div>
        <p className="setup-bubble" aria-live="polite">
          {welcome
            ? `${welcome.nickname}, 반가워!`
            : pinStep
              ? '부모님이 비밀번호를 정해 주세요'
              : '안녕! 나는 몽글이야. 네 별명을 알려 줘!'}
        </p>
      </motion.div>

      {pinStep && !welcome ? (
        <div className="setup-form setup-pin" data-testid="setup-pin">
          <PinSetup
            busy={pinBusy}
            error={pinError}
            onDone={(pin) => {
              void savePin(pin);
            }}
          />
        </div>
      ) : null}

      <form className="setup-form" onSubmit={onSubmit} noValidate hidden={pinStep !== null && welcome === null}>
        <motion.div {...rise(1)} data-entrance>
          <div ref={cardScope} className="setup-card">
            <label className="setup-label" htmlFor={ids.nickname}>
              별명
            </label>
            <div className="setup-input-wrap">
              <input
                id={ids.nickname}
                className="setup-input"
                type="text"
                name="nickname"
                value={nickname}
                maxLength={INPUT_CAP}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="done"
                aria-describedby={`${ids.hint} ${ids.problems}`}
                aria-invalid={visible.some((p) => p !== 'grade_missing')}
                disabled={welcome !== null}
                onChange={(e) => {
                  typedOnce.current = true;
                  setTouched(true);
                  setNickname(e.target.value);
                }}
              />
              <span className="setup-count" aria-hidden="true" data-over={length > NICKNAME_MAX ? 'true' : undefined}>
                {length}/{NICKNAME_MAX}
              </span>
            </div>
            <p id={ids.hint} className="setup-hint">
              진짜 이름 말고 별명으로 해요
            </p>

            <p id={ids.gradeLabel} className="setup-label setup-label--grade">
              몇 학년이야?
            </p>
            <GradePicker
              value={grade}
              labelledBy={ids.gradeLabel}
              describedBy={ids.problems}
              onChange={(g) => {
                setGrade(g);
                onGradePreview(g);
              }}
            />

            <div id={ids.problems} className="setup-problems" aria-live="polite" data-testid="setup-problems">
              {visible.map((p) => (
                <motion.p
                  key={p}
                  className="setup-problem"
                  initial={reduceMotion ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={BOUNCE_TIMING}
                >
                  {SETUP_PROBLEM_TEXT[p]}
                </motion.p>
              ))}
            </div>
          </div>
        </motion.div>

        <motion.div className="setup-start" data-entrance {...rise(2)}>
          <motion.div
            animate={ready && !reduceMotion ? { scale: WAKE_SCALE } : { scale: 1 }}
            transition={BOUNCE_TIMING}
          >
            <Button
              className="setup-start-button"
              aria-disabled={!ready || welcome !== null}
              data-ready={ready ? 'true' : 'false'}
              sound={null}
              onClick={submit}
            >
              시작하기!
            </Button>
          </motion.div>
        </motion.div>
      </form>

      {welcome && (
        <button
          type="button"
          className="setup-skip"
          aria-label="홈으로 바로 가기"
          onClick={() => {
            enterProfile(welcome);
          }}
        />
      )}
    </main>
  );
}

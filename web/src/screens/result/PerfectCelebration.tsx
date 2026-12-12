import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Mascot } from '../../components/Mascot';
import { StarIcon } from '../../components/StarIcon';
import type { GradeBand } from '../../lib/grade';
import {
  makeConfetti,
  PERFECT_FADE_MS,
  PERFECT_MS,
  PERFECT_REDUCED_MS,
  PERFECT_TAP_FADE_MS,
} from '../../lib/reward';
import { perfectCopy } from '../../lib/rewardCopy';
import { useSound } from '../../sound/soundContext';
import './PerfectCelebration.css';

interface PerfectCelebrationProps {
  band: GradeBand;
  total: number;
  /** Called once when the celebration is over (by itself or by a tap). */
  onDone: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];
const MASCOT_SIZE: Readonly<Record<GradeBand, number>> = { '1-2': 200, '3-4': 176, '5-6': 120 };
const CONFETTI_COUNT: Readonly<Record<GradeBand, number>> = { '1-2': 12, '3-4': 12, '5-6': 6 };

/**
 * "다 맞았어요!" (result-reward.md 1절): full-screen celebration, 1.6s then it fades out; a tap ends it at once.
 * transform/opacity only. Reduced motion: fades only, over in 1.2s. Sound: the one "celebrate".
 */
export function PerfectCelebration({ band, total, onDone }: PerfectCelebrationProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const { play } = useSound();
  const copy = perfectCopy(band, total);
  const [leaving, setLeaving] = useState<'auto' | 'tap' | null>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);
  // Confetti in mint, coral and white only (the page's own palette keeps it calm).
  const confetti = useMemo(() => makeConfetti(CONFETTI_COUNT[band], Math.random, 150, ['mint', 'coral']), [band]);

  // The cleanup keeps StrictMode from playing the sound twice.
  useEffect(() => {
    const id = window.setTimeout(() => {
      play('celebrate');
    }, 0);
    return () => {
      window.clearTimeout(id);
    };
  }, [play]);

  // Fade out at the end, then hand over.
  const showMs = (reduceMotion ? PERFECT_REDUCED_MS : PERFECT_MS) - PERFECT_FADE_MS;
  useEffect(() => {
    const id = window.setTimeout(() => {
      setLeaving((was) => was ?? 'auto');
    }, showMs);
    return () => {
      window.clearTimeout(id);
    };
  }, [showMs]);
  useEffect(() => {
    if (!leaving) return undefined;
    const id = window.setTimeout(
      () => {
        done.current();
      },
      leaving === 'tap' ? PERFECT_TAP_FADE_MS : PERFECT_FADE_MS,
    );
    return () => {
      window.clearTimeout(id);
    };
  }, [leaving]);

  const rise = (delay: number, from: Record<string, number>, ease: Bezier = OUT, duration = 0.28) =>
    reduceMotion
      ? { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.12 } }
      : { initial: { opacity: 0, ...from }, animate: { opacity: 1, x: 0, y: 0, scale: 1, rotate: 0 }, transition: { duration, delay, ease } };

  return (
    <motion.div
      className="perfect"
      role="status"
      data-testid="perfect-celebration"
      data-leaving={leaving ?? 'no'}
      initial={{ opacity: 0 }}
      animate={{ opacity: leaving ? 0 : 1 }}
      transition={{ duration: leaving === 'tap' ? PERFECT_TAP_FADE_MS / 1000 : leaving ? PERFECT_FADE_MS / 1000 : 0.16, ease: OUT }}
      onClick={() => {
        setLeaving((was) => was ?? 'tap');
      }}
    >
      {!reduceMotion ? (
        <div className="perfect-confetti" aria-hidden="true" data-testid="confetti">
          {confetti.map((p) => (
            <motion.span
              key={p.id}
              className={`confetti-piece confetti-piece--${p.color}`}
              initial={{ x: p.dx * 0.4, y: -260, rotate: 0, opacity: 1 }}
              animate={{ x: p.dx, y: 360 + p.dy * 0.4, rotate: p.rotate, opacity: [1, 1, 0] }}
              transition={{ duration: 1.4, delay: p.delay, ease: OUT }}
            />
          ))}
        </div>
      ) : null}
      <div className="perfect-column">
        <motion.span
          className="perfect-mascot"
          aria-hidden="true"
          {...(reduceMotion ? rise(0, {}) : rise(0, { scale: 0.6 }, SPRING, 0.36))}
        >
          <motion.span
            className="perfect-jump"
            animate={reduceMotion ? {} : { y: [0, -22, 0] }}
            transition={{ duration: 0.5, delay: 0.2, ease: OUT }}
          >
            <Mascot expression="cheer" size={MASCOT_SIZE[band]} />
          </motion.span>
        </motion.span>
        <motion.h1 className="perfect-title" {...rise(0.12, { y: 12 })}>
          {copy.title}
        </motion.h1>
        {copy.sub ? (
          <motion.p className="perfect-sub" {...rise(0.18, { y: 12 })}>
            {copy.sub}
          </motion.p>
        ) : null}
        <motion.span className="perfect-star" aria-hidden="true" {...(reduceMotion ? rise(0, {}) : rise(0.24, { scale: 0, rotate: -30 }, SPRING, 0.5))}>
          <StarIcon filled size={120} />
        </motion.span>
        {copy.tapHint ? <p className="perfect-tap" aria-hidden="true">{copy.tapHint}</p> : null}
      </div>
    </motion.div>
  );
}

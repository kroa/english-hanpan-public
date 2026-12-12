import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import type { GradeBand } from '../lib/grade';
import { streakChipLabel, streakChipText, type ResultStreak } from '../lib/streak';
import { Icon } from './Icon';
import './StreakChip.css';

interface StreakChipProps {
  band: GradeBand;
  result: ResultStreak;
  /** Reduced motion or a tap: show the final state at once. */
  instant: boolean;
  /** Called once when the chip appears (the "streak" sound). */
  onShow: () => void;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];

/** Result timeline (ms from the screen opening, streak-screens.md 3-2). The whole thing ends by 1600. */
export const CHIP_AT_MS = 1120;
const COUNT_AT_MS = 1200;
const DONE_AT_MS = 1480;
const SPARKLE_MS = 400;
const SPARKLE_OFFSETS = [-28, 0, 28] as const;

/** "연속 3일째!" chip under the star pill: appears, the flame pops, the number counts up, a new best gets a tag. */
export function StreakChip({ band, result, instant, onShow }: StreakChipProps) {
  const [value, setValue] = useState(instant ? result.streak : result.from);
  const [popped, setPopped] = useState(0);
  const [timedDone, setDone] = useState(instant);
  // A tap (or reduced motion) shows the final state at once, without waiting for the timers.
  const shown = instant ? result.streak : value;
  const done = instant || timedDone;
  const calm = band === '5-6';

  useEffect(() => {
    if (instant) return undefined;
    const count = window.setTimeout(() => {
      setValue(result.streak);
      if (result.from !== result.streak) setPopped((n) => n + 1);
    }, COUNT_AT_MS);
    const end = window.setTimeout(() => {
      setDone(true);
    }, DONE_AT_MS);
    return () => {
      window.clearTimeout(count);
      window.clearTimeout(end);
    };
  }, [instant, result.from, result.streak]);

  useEffect(() => {
    const id = window.setTimeout(onShow, instant ? 0 : CHIP_AT_MS);
    return () => {
      window.clearTimeout(id);
    };
    // plays once per mount; onShow is stable enough (the sound call)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const text = streakChipText(band, result.kind, shown);
  const showTag = result.newBest;

  return (
    <motion.div
      className="streak-chip"
      role="status"
      aria-label={streakChipLabel(result)}
      data-testid="streak-chip"
      data-kind={result.kind}
      data-streak={result.streak}
      data-new-best={result.newBest}
      data-phase={done ? 'done' : 'running'}
      {...(instant
        ? { initial: false }
        : { initial: { opacity: 0, scale: 0.9 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.28, delay: CHIP_AT_MS / 1000, ease: SPRING } })}
    >
      <div className="streak-chip-body" aria-hidden="true">
        <motion.span
          className="streak-chip-flame"
          {...(instant
            ? { initial: false }
            : {
                initial: { scale: 0.6 },
                animate: { scale: [0.6, calm ? 1.15 : 1.3, 1] },
                transition: { duration: 0.36, delay: CHIP_AT_MS / 1000, ease: SPRING },
              })}
        >
          <Icon name="flame" size={24} />
        </motion.span>
        <span
          key={popped}
          className={`streak-chip-text${popped > 0 ? ' streak-chip-text--pop' : ''}`}
          data-testid="streak-chip-text"
        >
          {text ?? shown}
        </span>
        {showTag ? (
          <motion.span
            className="streak-chip-tag"
            data-testid="streak-chip-tag"
            {...(instant
              ? { initial: false }
              : {
                  initial: { opacity: 0, scale: 0.6 },
                  animate: { opacity: 1, scale: 1 },
                  transition: { duration: 0.28, delay: COUNT_AT_MS / 1000, ease: SPRING },
                })}
          >
            {band === '1-2' ? <Icon name="trophy" size={16} /> : '최고 기록'}
          </motion.span>
        ) : null}
      </div>
      {showTag && !instant ? (
        <span className="streak-chip-sparkles" aria-hidden="true">
          {SPARKLE_OFFSETS.map((x) => (
            <motion.span
              key={x}
              className="streak-chip-sparkle"
              style={{ left: `calc(50% + ${String(x)}px)` }}
              initial={{ opacity: 0, y: 0 }}
              animate={{ opacity: [0, 1, 0], y: -12 }}
              transition={{ duration: SPARKLE_MS / 1000, delay: COUNT_AT_MS / 1000, ease: OUT }}
            >
              <Icon name="sparkle" size={16} />
            </motion.span>
          ))}
        </span>
      ) : null}
    </motion.div>
  );
}

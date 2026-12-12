import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { Button } from '../../components/Button';
import { Mascot } from '../../components/Mascot';
import { StarIcon } from '../../components/StarIcon';
import type { GradeBand } from '../../lib/grade';
import { CountUp } from '../home/CountUp';
import './LimitScreen.css';

/** "오늘은 여기까지" (T15, first-game-screens.md 4절). Calm: no price, no timer, no warning color or sound. */
export function LimitScreen({ band, starsToday, onHome }: { band: GradeBand; starsToday: number; onHome: () => void }) {
  const reduceMotion = useReducedMotion() ?? false;
  const [bump, setBump] = useState(0);
  const rise = (i: number) => ({
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.28, delay: 0.2 + i * 0.08, ease: [0.22, 1, 0.36, 1] as const },
  });
  return (
    <main className="limit" data-testid="limit-screen">
      <motion.div
        className="limit-art"
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
      >
        <motion.button
          type="button"
          className="limit-mascot"
          tabIndex={-1}
          animate={bump > 0 && !reduceMotion ? { scale: [1, 0.96, 1] } : {}}
          transition={{ duration: 0.28 }}
          onClick={() => {
            setBump((n) => n + 1);
          }}
        >
          <span key={bump} className="limit-mascot-inner">
            <Mascot expression="sleep" size="var(--limit-mascot)" idle={false} />
          </span>
        </motion.button>
        <span className="limit-z" aria-hidden="true">
          <span>z</span>
          <span>z</span>
          <span>z</span>
        </span>
      </motion.div>
      <motion.h1 className="limit-title" {...rise(0)}>
        오늘은 여기까지!
        <span className="limit-subtitle">내일 또 만나요</span>
      </motion.h1>
      {band !== '1-2' ? (
        <motion.p className="limit-note" {...rise(1)}>
          눈도 쉬고 물도 마셔요
        </motion.p>
      ) : null}
      <motion.div className="limit-stars" aria-label={`오늘 받은 별 ${starsToday}개`} role="img" {...rise(2)}>
        <StarIcon filled size={32} />
        {band !== '1-2' ? <span className="limit-stars-label">오늘 받은 별</span> : null}
        <CountUp from={0} to={starsToday} reduceMotion={reduceMotion} delayMs={400} durationMs={400} className="limit-stars-value" />
      </motion.div>
      <motion.div className="limit-actions" {...rise(3)}>
        <Button onClick={onHome}>홈으로</Button>
      </motion.div>
    </main>
  );
}

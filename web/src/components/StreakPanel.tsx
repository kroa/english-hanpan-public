import { motion } from 'framer-motion';
import type { GradeBand } from '../lib/grade';
import { STAGGER_S } from '../lib/motion';
import { streakHomeText, streakSentence, WEEKDAYS, type StreakView } from '../lib/streak';
import { Icon } from './Icon';
import './StreakPanel.css';

interface StreakPanelProps {
  band: GradeBand;
  view: StreakView;
  reduceMotion: boolean;
}

type Bezier = [number, number, number, number];
const SPRING: Bezier = [0.34, 1.56, 0.64, 1];
const OUT: Bezier = [0.22, 1, 0.36, 1];
const FLAME_SIZE = { '1-2': 40, '3-4': 28, '5-6': 24 } as const;
/** Days with this streak or more get the little sparkle next to the flame. */
const SPARKLE_FROM = 7;

/** Home attendance slot (docs/design/streak-screens.md 1~2절): flame + number, this week's 7 cells, by grade band. Display only. */
export function StreakPanel({ band, view, reduceMotion }: StreakPanelProps) {
  const text = streakHomeText(band, view);
  const bar = band === '5-6';
  const flameState = view.streak === 0 ? 'zero' : view.attended ? 'lit' : 'open';
  const appear = (delay: number, from: Record<string, number>, ease: Bezier, duration: number) =>
    reduceMotion
      ? { initial: false as const }
      : { initial: { opacity: 0, ...from }, animate: { opacity: 1, scale: 1 }, transition: { duration, delay, ease } };

  return (
    <motion.div
      className="streak"
      role="group"
      aria-label={streakSentence(view)}
      data-testid="streak-panel"
      data-streak={view.streak}
      data-best={view.best}
      data-attended={view.attended}
      {...(reduceMotion ? { initial: false } : { initial: { opacity: 0 }, animate: { opacity: 1 }, transition: { duration: 0.2, ease: OUT } })}
    >
      <div className="streak-inner" aria-hidden="true">
        <motion.div className="streak-head" {...appear(0.1, { scale: 0.8 }, SPRING, 0.28)}>
          <span className={`streak-flame streak-flame--${flameState}`} data-testid="streak-flame" data-state={flameState}>
            <Icon name="flame" size={FLAME_SIZE[band]} />
          </span>
          {view.streak >= SPARKLE_FROM ? (
            <span className="streak-sparkle" data-testid="streak-sparkle">
              <Icon name="sparkle" size={16} />
            </span>
          ) : null}
          {band === '1-2' ? (
            view.streak > 0 ? (
              <span className="streak-number" data-testid="streak-number">
                {view.streak}
              </span>
            ) : null
          ) : (
            <span className="streak-title" data-testid="streak-title">
              {text.title}
            </span>
          )}
          {band === '3-4' && text.bestText ? (
            <span className="streak-best" data-testid="streak-best">
              <Icon name="trophy" size={16} />
              {text.bestText}
            </span>
          ) : null}
          {bar && view.attended ? (
            <span className="streak-done-mark" data-testid="streak-done-mark">
              <Icon name="check" size={20} />
            </span>
          ) : null}
        </motion.div>

        <div className={`streak-cells${bar ? ' streak-cells--bar' : ''}`} data-testid="streak-cells">
          {view.cells.map((state, i) => (
            <div className="streak-col" key={WEEKDAYS[i]}>
              <motion.span
                className="streak-cell"
                data-testid="streak-cell"
                data-state={state}
                data-today={state === 'today' || state === 'today-done'}
                aria-current={state === 'today' || state === 'today-done' ? 'date' : undefined}
                {...appear(0.28 + i * STAGGER_S, { scale: 0 }, SPRING, 0.28)}
              >
                {!bar && (state === 'done' || state === 'today-done') ? <Icon name="check" size={16} /> : null}
              </motion.span>
              {band !== '1-2' ? (
                <span className={`streak-day${i === view.todayIndex ? ' streak-day--today' : ''}`}>{WEEKDAYS[i]}</span>
              ) : null}
            </div>
          ))}
        </div>

        {text.status ? (
          <p className="streak-status" data-testid="streak-status">
            {view.attended ? <Icon name="check" size={16} /> : null}
            {text.status}
          </p>
        ) : null}
      </div>
    </motion.div>
  );
}

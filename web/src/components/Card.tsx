import { motion } from 'framer-motion';
import { useEffect, useRef, type ReactNode } from 'react';
import {
  POP_KEYFRAMES,
  POP_TIMING,
  SHAKE_KEYFRAMES,
  SHAKE_TIMING,
  SPRING_ENTER,
  STAGGER_S,
  prefersReducedMotion,
} from '../lib/motion';
import './Card.css';

export type CardState = 'idle' | 'correct' | 'retry';

interface CardProps {
  state?: CardState;
  /** Position in a list, for the staggered entrance. */
  index?: number;
  /** Changing this replays the state animation (shake / pop). */
  replayKey?: number;
  onPress?: () => void;
  children: ReactNode;
}

export function Card({ state = 'idle', index = 0, replayKey = 0, onPress, children }: CardProps) {
  const innerRef = useRef<HTMLDivElement & HTMLButtonElement>(null);

  useEffect(() => {
    const el = innerRef.current;
    if (!el || state === 'idle' || prefersReducedMotion() || typeof el.animate !== 'function') {
      return undefined;
    }
    const anim =
      state === 'retry'
        ? el.animate(SHAKE_KEYFRAMES, SHAKE_TIMING)
        : el.animate(POP_KEYFRAMES, POP_TIMING);
    return () => {
      anim.cancel();
    };
  }, [state, replayKey]);

  const className = `card card--${state}${onPress ? ' card--pressable' : ''}`;
  const badge =
    state === 'correct' ? (
      <span className="card-badge card-badge--correct">
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" className="card-check">
          <path d="M5 12.5l4.5 4.5L19 7.5" />
        </svg>
        정답!
      </span>
    ) : state === 'retry' ? (
      <span className="card-badge card-badge--retry">다시 해볼까?</span>
    ) : null;

  return (
    <motion.div
      className="card-shell"
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING_ENTER, delay: index * STAGGER_S }}
    >
      {onPress ? (
        <button
          ref={innerRef}
          type="button"
          className={className}
          data-state={state}
          onClick={onPress}
        >
          {children}
          {badge}
        </button>
      ) : (
        <div ref={innerRef} className={className} data-state={state}>
          {children}
          {badge}
        </div>
      )}
    </motion.div>
  );
}

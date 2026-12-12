import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { SHAKE_KEYFRAMES, SHAKE_TIMING, POP_KEYFRAMES, POP_TIMING, prefersReducedMotion } from '../lib/motion';
import { usePress } from '../hooks/usePress';
import { Icon } from './Icon';
import './ChoiceCard.css';

/**
 * idle: tappable. correct: mint + check. wrong: lavender, dimmed picture, no longer tappable.
 * reveal: mint + bulb (a hint, not a win). faded: another card won this turn, picture steps back.
 */
export type ChoiceState = 'idle' | 'correct' | 'wrong' | 'reveal' | 'faded';

interface ChoiceCardProps {
  emoji: string;
  /** Neutral name, e.g. "그림 1": never the answer word. */
  label: string;
  state: ChoiceState;
  index: number;
  /** While feedback plays every card ignores taps. */
  locked: boolean;
  onPress: () => void;
}

export function ChoiceCard({ emoji, label, state, index, locked, onPress }: ChoiceCardProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const inactive = state === 'wrong';
  const { pressed, handlers } = usePress(inactive || locked);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return undefined;
    let anim: Animation | null = null;
    if (state === 'wrong') anim = el.animate(SHAKE_KEYFRAMES, SHAKE_TIMING);
    else if (state === 'correct') anim = el.animate(POP_KEYFRAMES, POP_TIMING);
    else if (state === 'reveal')
      anim = el.animate([1, 1.08, 1, 1.08, 1].map((s) => ({ transform: `scale(${s})` })), { duration: 720, delay: 400, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
    return () => {
      anim?.cancel();
    };
  }, [state]);

  return (
    <motion.div
      className="choice-shell"
      initial={{ opacity: 0, y: 24, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1], delay: index * 0.08 }}
    >
      <button
        {...handlers}
        ref={ref}
        type="button"
        className={`choice choice--${state}`}
        aria-label={label}
        aria-disabled={inactive ? 'true' : undefined}
        data-state={state}
        data-pressed={pressed ? 'true' : undefined}
        data-locked={locked ? 'true' : undefined}
        data-testid="choice"
        onClick={() => {
          if (!inactive && !locked) onPress();
        }}
      >
        <span className="choice-emoji" aria-hidden="true">
          {emoji}
        </span>
        {state === 'correct' ? (
          <span className="choice-mark choice-mark--check" data-testid="choice-check">
            <Icon name="check" size={28} />
          </span>
        ) : null}
        {state === 'reveal' ? (
          <span className="choice-mark choice-mark--hint" data-testid="choice-hint">
            <Icon name="bulb" size={28} />
          </span>
        ) : null}
      </button>
    </motion.div>
  );
}

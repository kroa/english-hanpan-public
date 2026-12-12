import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { usePress } from '../hooks/usePress';
import { POP_KEYFRAMES, POP_TIMING, SHAKE_KEYFRAMES, SHAKE_TIMING, prefersReducedMotion } from '../lib/motion';
import { Icon } from './Icon';
import type { ChoiceState } from './ChoiceCard';
import './TalkChoice.css';

interface TalkChoiceProps {
  /** English sentence (also the button's accessible name). */
  text: string;
  /** Korean meaning under the sentence while "뜻" is on (3~6학년). */
  meaning?: string | null;
  emoji?: string | undefined;
  state: ChoiceState;
  index: number;
  /** While feedback plays every choice ignores taps. */
  locked: boolean;
  /** The picked sentence moved up into "my bubble": the button fades out in place (layout kept). */
  moved?: boolean;
  onPress: () => void;
}

const REVEAL_KEYFRAMES: Keyframe[] = [1, 1.06, 1, 1.06, 1].map((s) => ({ transform: `scale(${s})` }));

/**
 * Sentence choice of the conversation screen (conversation-screens.md 3-1, ChoiceCard widened for text).
 * States: idle, correct (mint + check), wrong (lavender, picture dimmed, no longer tappable),
 * reveal (mint + bulb, a hint not a win), faded (another choice moved the talk on).
 */
export function TalkChoice({ text, meaning = null, emoji, state, index, locked, moved = false, onPress }: TalkChoiceProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const inactive = state === 'wrong';
  const { pressed, handlers } = usePress(inactive || locked);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return undefined;
    let anim: Animation | null = null;
    if (state === 'wrong') anim = el.animate(SHAKE_KEYFRAMES, SHAKE_TIMING);
    else if (state === 'correct') anim = el.animate(POP_KEYFRAMES, POP_TIMING);
    else if (state === 'reveal') {
      anim = el.animate(REVEAL_KEYFRAMES, { duration: 720, delay: 400, easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)' });
    }
    return () => {
      anim?.cancel();
    };
  }, [state]);

  return (
    <motion.div
      className="talk-choice-shell"
      data-entrance
      initial={{ opacity: 0, y: 24, scale: 0.9 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1], delay: index * 0.08 }}
    >
      <button
        {...handlers}
        ref={ref}
        type="button"
        className={`talk-choice talk-choice--${state}`}
        aria-disabled={inactive ? 'true' : undefined}
        data-state={state}
        data-pressed={pressed ? 'true' : undefined}
        data-locked={locked ? 'true' : undefined}
        data-moved={moved ? 'true' : undefined}
        aria-hidden={moved ? 'true' : undefined}
        tabIndex={moved ? -1 : undefined}
        data-testid="talk-choice"
        onClick={() => {
          if (!inactive && !locked) onPress();
        }}
      >
        {emoji ? (
          <span className="talk-choice-emoji" aria-hidden="true">
            {emoji}
          </span>
        ) : null}
        <span className="talk-choice-text">
          <span className="talk-choice-en" lang="en">
            {text}
          </span>
          {meaning ? <span className="talk-choice-ko">{meaning}</span> : null}
        </span>
        {state === 'correct' ? (
          <span className="talk-choice-mark talk-choice-mark--check" data-testid="talk-choice-check" aria-hidden="true">
            <Icon name="check" size={24} />
          </span>
        ) : null}
        {state === 'reveal' ? (
          <span className="talk-choice-mark talk-choice-mark--hint" data-testid="talk-choice-hint" aria-hidden="true">
            <Icon name="bulb" size={24} />
          </span>
        ) : null}
      </button>
    </motion.div>
  );
}

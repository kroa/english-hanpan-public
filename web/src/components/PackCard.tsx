import { motion } from 'framer-motion';
import { useEffect, useRef } from 'react';
import { usePress } from '../hooks/usePress';
import { prefersReducedMotion } from '../lib/motion';
import { useSound } from '../sound/soundContext';
import { Badge } from './Badge';
import { Icon } from './Icon';
import './PackCard.css';

interface PackCardProps {
  icon: string;
  title: string;
  /** "단어 N개" under the title (open packs, 3~6학년). */
  subtitle?: string | null;
  locked: boolean;
  lockedNote: string;
  index: number;
  /** Changing this replays the short "not yet" sway of a locked card. */
  nudgeKey?: number;
  onPress: () => void;
}

const NUDGE = [0, -4, 4, -3, 3, 0].map((x) => ({ transform: `translateX(${x}px)` }));

/** Word pack card on home: open packs start a game, locked ones only explain (no price, no input). */
export function PackCard({ icon, title, subtitle = null, locked, lockedNote, index, nudgeKey = 0, onPress }: PackCardProps) {
  const { play } = useSound();
  const { pressed, handlers } = usePress(false);
  const ref = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (nudgeKey === 0 || !el || prefersReducedMotion() || typeof el.animate !== 'function') return undefined;
    const anim = el.animate(NUDGE, { duration: 240, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' });
    return () => {
      anim.cancel();
    };
  }, [nudgeKey]);

  return (
    <motion.li
      className="pack-item"
      initial={{ opacity: 0, y: 16 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1], delay: Math.min(index, 5) * 0.08 }}
    >
      <button
        {...handlers}
        ref={ref}
        type="button"
        className={`pack-card${locked ? ' pack-card--locked' : ''}`}
        data-pressed={pressed ? 'true' : undefined}
        data-locked={locked ? 'true' : 'false'}
        data-testid="pack-card"
        onClick={() => {
          play('tap');
          onPress();
        }}
      >
        <span className="pack-card-tile" aria-hidden="true">
          <span className="pack-card-emoji">{icon}</span>
        </span>
        <span className="pack-card-text">
          <span className="pack-card-title">{title}</span>
          {locked ? <Badge>{lockedNote}</Badge> : subtitle ? <span className="pack-card-sub">{subtitle}</span> : null}
        </span>
        <span className="pack-card-end">
          <Icon name={locked ? 'lock' : 'arrow'} />
        </span>
      </button>
    </motion.li>
  );
}

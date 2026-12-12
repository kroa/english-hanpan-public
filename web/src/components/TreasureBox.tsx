import { motion, useReducedMotion } from 'framer-motion';
import chestUrl from '../assets/treasure/chest.svg';
import './TreasureBox.css';

/** idle sways while waiting, still does not (5~6학년), shaking is the opening shake. */
export type TreasureBoxState = 'idle' | 'still' | 'shaking';

interface TreasureBoxProps {
  state: TreasureBoxState;
  /** Width in px; the height follows the drawing (176x150). */
  size?: number;
  /** Tilt used when two boxes are stacked behind each other. */
  tilt?: number;
}

/**
 * The treasure box drawing (our own SVG, coral with a mint lock; no gold, that is for stars and stickers).
 * Props only: idle waits with a small sway every 2.4s, shaking is the opening shake (result-reward.md 3·4절).
 * Decorative: the dialog around it carries the accessible text. transform only.
 */
export function TreasureBox({ state, size = 176, tilt = 0 }: TreasureBoxProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const animate = reduceMotion || state === 'still'
    ? { rotate: tilt }
    : state === 'shaking'
      ? { rotate: [tilt, -8, 8, -8, 8, tilt], scale: [1, 1.04, 1.08] }
      : { rotate: [tilt, tilt - 6, tilt + 5, tilt - 4, tilt] };
  const transition = reduceMotion || state === 'still'
    ? { duration: 0 }
    : state === 'shaking'
      ? { duration: 0.5, ease: 'easeInOut' as const }
      : { duration: 0.6, ease: 'easeInOut' as const, repeat: Infinity, repeatDelay: 1.8 };
  return (
    <motion.img
      className="treasure-box"
      src={chestUrl}
      alt=""
      width={size}
      height={Math.round((size * 150) / 176)}
      data-testid="treasure-box"
      data-state={state}
      animate={animate}
      transition={transition}
    />
  );
}

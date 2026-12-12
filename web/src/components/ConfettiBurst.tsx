import { motion, useReducedMotion } from 'framer-motion';
import { useState } from 'react';
import { makeConfetti, type ConfettiColor } from '../lib/reward';
import './Confetti.css';

/** Reads the grade theme's --confetti-count (tokens.css) at burst time. */
function themeConfettiCount(fallback: number): number {
  if (typeof document === 'undefined') return fallback;
  const value = Number.parseInt(getComputedStyle(document.documentElement).getPropertyValue('--confetti-count'), 10);
  return Number.isFinite(value) ? value : fallback;
}

/** One-shot confetti centered on its positioned parent. Renders nothing under reduced motion. */
export function ConfettiBurst({
  count,
  radius = 120,
  palette,
  max,
}: {
  count?: number;
  radius?: number;
  /** Colors to cycle through (default: all four). */
  palette?: readonly ConfettiColor[];
  /** Upper limit on pieces (default CONFETTI_MAX). */
  max?: number;
}) {
  const reduceMotion = useReducedMotion() ?? false;
  const [pieces] = useState(() => makeConfetti(count ?? themeConfettiCount(10), Math.random, radius, palette, max));
  if (reduceMotion) return null;
  return (
    <div className="confetti-burst" aria-hidden="true" data-testid="confetti">
      {pieces.map((p) => (
        <motion.span
          key={p.id}
          className={`confetti-piece confetti-piece--${p.color}`}
          initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 0.6 }}
          animate={{ x: p.dx, y: p.dy + 40, rotate: p.rotate, opacity: [1, 1, 0], scale: 1 }}
          transition={{ duration: 0.9, delay: p.delay, ease: [0.22, 1, 0.36, 1] }}
        />
      ))}
    </div>
  );
}

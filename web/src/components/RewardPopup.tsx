import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useMemo } from 'react';
import { makeConfetti, REWARD_AUTO_CLOSE_MS, CONFETTI_MAX } from '../lib/reward';
import { useAutoClose } from '../hooks/useAutoClose';
import { Mascot } from './Mascot';
import { StarIcon } from './StarIcon';
import './Confetti.css';
import './RewardPopup.css';

interface RewardPopupProps {
  open: boolean;
  onClose: () => void;
  title: string;
  stars?: number;
}

/** Full-screen celebration. Closes itself after REWARD_AUTO_CLOSE_MS; any tap closes it at once. */
export function RewardPopup({ open, onClose, title, stars = 3 }: RewardPopupProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const titleId = useId();
  useAutoClose(open, REWARD_AUTO_CLOSE_MS, onClose);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  // New confetti layout each time the popup opens.
  const confetti = useMemo(() => (open ? makeConfetti(CONFETTI_MAX) : []), [open]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="reward-overlay"
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          data-testid="reward-popup"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.16 } }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
        >
          <button
            type="button"
            className="reward-dismiss"
            aria-label="탭하면 닫혀요"
            autoFocus
            onClick={onClose}
          />
          {!reduceMotion && (
            <div className="reward-confetti" aria-hidden="true" data-testid="confetti">
              {confetti.map((p) => (
                <motion.span
                  key={p.id}
                  className={`confetti-piece confetti-piece--${p.color}`}
                  initial={{ x: 0, y: 0, rotate: 0, opacity: 1, scale: 0.6 }}
                  animate={{ x: p.dx, y: p.dy + 60, rotate: p.rotate, opacity: [1, 1, 0], scale: 1 }}
                  transition={{ duration: 1, delay: p.delay, ease: [0.22, 1, 0.36, 1] }}
                />
              ))}
            </div>
          )}
          <motion.div
            className="reward-card"
            initial={{ scale: 0.6, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ duration: 0.36, ease: [0.34, 1.56, 0.64, 1] }}
          >
            <motion.div
              animate={reduceMotion ? {} : { y: [0, -24, 0] }}
              transition={{ duration: 0.5, delay: 0.15, ease: [0.65, 0, 0.35, 1] }}
            >
              <Mascot expression="happy" size={120} idle={false} />
            </motion.div>
            <h2 id={titleId} className="reward-title">
              {title}
            </h2>
            <div className="reward-stars" aria-label={`별 ${stars}개`} role="img">
              {Array.from({ length: stars }, (_, i) => (
                <StarIcon key={i} filled size={40} />
              ))}
            </div>
            <p className="reward-hint">탭하면 닫혀요</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

import { AnimatePresence, motion } from 'framer-motion';
import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from './Button';
import { Mascot } from './Mascot';
import './ConfirmDialog.css';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  note: string | null;
  stayLabel: string;
  leaveLabel: string;
  /** Tap outside and Esc also mean "stay". */
  onStay: () => void;
  onLeave: () => void;
}

/** Modal question with a safe default (stay). Focus starts on stay and is trapped between the two buttons. */
export function ConfirmDialog({ open, title, note, stayLabel, leaveLabel, onStay, onLeave }: ConfirmDialogProps) {
  const titleId = useId();
  const cardRef = useRef<HTMLDivElement>(null);

  // Layout effect: the key listener is in place before the browser handles the next event (no Esc lost).
  useLayoutEffect(() => {
    if (!open) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onStay();
        return;
      }
      if (e.key !== 'Tab') return;
      const buttons = [...(cardRef.current?.querySelectorAll('button') ?? [])];
      const first = buttons[0];
      const last = buttons[buttons.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onStay]);

  return (
    <AnimatePresence>
      {open ? (
        <motion.div
          className="confirm-overlay"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.16 } }}
          exit={{ opacity: 0, transition: { duration: 0.16 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onStay();
          }}
        >
          <motion.div
            ref={cardRef}
            className="confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            data-testid="confirm-dialog"
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1, transition: { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.16 } }}
          >
            <Mascot expression="default" size={64} />
            <h2 id={titleId} className="confirm-title">
              {title}
            </h2>
            {note ? <p className="confirm-note">{note}</p> : null}
            <div className="confirm-actions">
              <Button variant="primary" className="confirm-stay" autoFocus onClick={onStay}>
                {stayLabel}
              </Button>
              <Button variant="secondary" className="confirm-leave" onClick={onLeave}>
                {leaveLabel}
              </Button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>
  );
}

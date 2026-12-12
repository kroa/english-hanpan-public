import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { EDIT_COPY } from './roomCopy';

interface ResetConfirmSheetProps {
  readonly open: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}

export function ResetConfirmSheet({ open, onCancel, onConfirm }: ResetConfirmSheetProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    sheetRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onCancel]);

  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="room-scrim"
          data-testid="room-reset-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onCancel();
          }}
        >
          <motion.div
            ref={sheetRef}
            className="room-sheet room-reset-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            data-testid="room-reset-sheet"
            initial={reduceMotion ? { opacity: 0 } : { y: '100%' }}
            animate={reduceMotion ? { opacity: 1 } : { y: 0, transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] } }}
            exit={reduceMotion ? { opacity: 0 } : { y: '100%', transition: { duration: 0.18, ease: 'easeIn' } }}
          >
            <span className="room-grip" aria-hidden="true" />
            <h2 id={titleId} className="room-sheet-title">
              {EDIT_COPY.resetTitle}
            </h2>
            <div className="room-sheet-actions">
              <button type="button" className="room-btn" data-testid="room-reset-cancel" onClick={onCancel}>
                {EDIT_COPY.resetCancel}
              </button>
              <button type="button" className="room-btn room-btn-primary" data-testid="room-reset-confirm" onClick={onConfirm}>
                {EDIT_COPY.resetConfirm}
              </button>
            </div>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

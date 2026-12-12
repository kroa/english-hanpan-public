import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import { Icon } from '../../components/Icon';
import { Mascot } from '../../components/Mascot';
import type { GradeBand } from '../../lib/grade';
import { IOS_STEPS } from '../../lib/installTone';
import './InstallSheet.css';

interface InstallSheetProps {
  open: boolean;
  band: GradeBand;
  onClose: () => void;
}

/** iOS Safari how-to (install-button.md 5절): bottom sheet, opens only when the button is pressed. */
export function InstallSheet({ open, band, onClose }: InstallSheetProps) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const steps = IOS_STEPS[band];

  useEffect(() => {
    if (!open) return undefined;
    const previous = document.activeElement;
    sheetRef.current?.focus();
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
        return;
      }
      if (e.key !== 'Tab') return;
      const focusable = [...(sheetRef.current?.querySelectorAll('button') ?? [])];
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && (document.activeElement === first || document.activeElement === sheetRef.current)) {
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
      document.body.style.overflow = overflow;
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, [open, onClose]);

  // Portal: `.home > *` forces position: relative on direct children, which would break the fixed overlay.
  return createPortal(
    <AnimatePresence>
      {open ? (
        <motion.div
          className="install-scrim"
          data-testid="install-sheet-scrim"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.2 } }}
          exit={{ opacity: 0, transition: { duration: 0.2 } }}
          onClick={(e) => {
            if (e.target === e.currentTarget) onClose();
          }}
        >
          <motion.div
            ref={sheetRef}
            className="install-sheet"
            role="dialog"
            aria-modal="true"
            aria-labelledby={titleId}
            tabIndex={-1}
            data-testid="install-sheet"
            initial={reduce ? { opacity: 0 } : { y: '100%' }}
            animate={reduce ? { opacity: 1 } : { y: 0, transition: { duration: 0.35, ease: [0.34, 1.56, 0.64, 1] } }}
            exit={reduce ? { opacity: 0 } : { y: '100%', transition: { duration: 0.2, ease: 'easeIn' } }}
          >
            <span className="install-grip" aria-hidden="true" />
            <div className="install-sheet-head">
              <Mascot expression="cheer" size={64} />
              <h2 id={titleId} className="install-sheet-title">
                앱으로 설치
              </h2>
            </div>
            <ol className="install-steps">
              {steps.map((text, i) => (
                <li key={text} className="install-step">
                  <span className="install-step-no" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span className="install-step-text">{text}</span>
                  {i === 0 ? (
                    <span className="install-step-art" aria-hidden="true">
                      <Icon name="share" size={32} />
                    </span>
                  ) : null}
                </li>
              ))}
            </ol>
            <span className="install-arrow" aria-hidden="true">
              <Icon name="arrow" size={24} />
            </span>
            <Button variant="secondary" className="install-close" data-testid="install-close" onClick={onClose}>
              닫기
            </Button>
          </motion.div>
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

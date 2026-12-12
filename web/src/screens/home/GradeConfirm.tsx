import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import { Mascot } from '../../components/Mascot';
import { gradeToBand, type Grade } from '../../lib/grade';
import { gradeConfirmNote, gradeConfirmTitle } from '../../lib/gradeCopy';
import { useModal } from './useModal';
import './GradeSheet.css';
import './GradeConfirm.css';

const SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];

interface GradeConfirmProps {
  open: boolean;
  grade: Grade;
  /** "맞아요" */
  onYes: () => void;
  /** "바꿀래요": the caller swaps this question for the grade sheet. */
  onChange: () => void;
}

/** One-time "N학년이 맞아?" after the storage migration (grade-screens.md 4절). Scrim tap and Esc do not close it. */
export function GradeConfirm({ open, grade, onYes, onChange }: GradeConfirmProps) {
  return createPortal(
    <AnimatePresence>{open ? <ConfirmBody key="confirm" grade={grade} onYes={onYes} onChange={onChange} /> : null}</AnimatePresence>,
    document.body,
  );
}

function ConfirmBody({ grade, onYes, onChange }: Omit<GradeConfirmProps, 'open'>) {
  const titleId = useId();
  const noteId = useId();
  const cardRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const polite = gradeToBand(grade) === '5-6';
  useModal(cardRef, null);

  useEffect(() => {
    cardRef.current?.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, []);

  return (
    <motion.div
      className="grade-scrim grade-scrim--center"
      data-testid="grade-confirm-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduce ? 0.001 : 0.2 } }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0.001 : 0.2 } }}
    >
      <motion.div
        ref={cardRef}
        className="grade-confirm"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={noteId}
        data-testid="grade-confirm"
        initial={reduce ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
        animate={{ opacity: 1, scale: 1, transition: { duration: reduce ? 0.001 : 0.32, ease: SPRING } }}
        exit={{ opacity: 0, transition: { duration: reduce ? 0.001 : 0.2 } }}
      >
        <Mascot expression="default" size={polite ? 56 : 80} />
        <h2 id={titleId} className="grade-confirm-title">
          {gradeConfirmTitle(grade)}
        </h2>
        <p id={noteId} className="grade-confirm-note">
          {gradeConfirmNote(grade)}
        </p>
        <Button className="grade-confirm-yes" data-testid="grade-confirm-yes" onClick={onYes}>
          맞아요
        </Button>
        <Button variant="secondary" className="grade-confirm-change" data-testid="grade-confirm-change" onClick={onChange}>
          바꿀래요
        </Button>
      </motion.div>
    </motion.div>
  );
}

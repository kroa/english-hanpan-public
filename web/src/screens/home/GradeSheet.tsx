import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button } from '../../components/Button';
import { WIDE_LANDSCAPE, useMediaQuery } from '../../hooks/useMediaQuery';
import type { Grade } from '../../lib/grade';
import { gradeKeptNote, gradeSheetNote } from '../../lib/gradeCopy';
import { GradePicker } from '../setup/GradePicker';
import { useModal } from './useModal';
import './GradeSheet.css';

const SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];
const OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

interface GradeSheetProps {
  open: boolean;
  /** The grade the child has now. */
  grade: Grade;
  /** "바꾸기" with another grade picked. */
  onChange: (grade: Grade) => void;
  /** "그만두기", the scrim and Esc: nothing changes. */
  onCancel: () => void;
  /** The close animation is done (the caller moves the focus back and applies a new mood). */
  onExitComplete: () => void;
}

/** "학년 바꾸기" (grade-screens.md 3절): bottom sheet, or a centred dialog on wide landscape screens. Props only. */
export function GradeSheet({ open, grade, onChange, onCancel, onExitComplete }: GradeSheetProps) {
  return createPortal(
    <AnimatePresence onExitComplete={onExitComplete}>
      {open ? <SheetBody key="sheet" grade={grade} onChange={onChange} onCancel={onCancel} /> : null}
    </AnimatePresence>,
    document.body,
  );
}

function SheetBody({ grade, onChange, onCancel }: Omit<GradeSheetProps, 'open' | 'onExitComplete'>) {
  const titleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion() ?? false;
  const wide = useMediaQuery(WIDE_LANDSCAPE);
  const [selected, setSelected] = useState<Grade>(grade);
  const changed = selected !== grade;
  useModal(sheetRef, onCancel);

  // Focus starts on the current grade (the checked radio).
  useEffect(() => {
    sheetRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus({ preventScroll: true });
  }, []);

  const enter = reduce ? { opacity: 0 } : wide ? { opacity: 0, scale: 0.94 } : { y: '100%' };
  const shown = reduce ? { opacity: 1 } : wide ? { opacity: 1, scale: 1 } : { y: 0 };
  const leave = reduce ? { opacity: 0 } : wide ? { opacity: 0, scale: 0.94 } : { y: '100%' };

  return (
    <motion.div
      className="grade-scrim"
      data-testid="grade-sheet-scrim"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1, transition: { duration: reduce ? 0.001 : 0.2 } }}
      exit={{ opacity: 0, transition: { duration: reduce ? 0.001 : 0.24 } }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <motion.div
        ref={sheetRef}
        className="grade-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        data-testid="grade-sheet"
        initial={enter}
        animate={{ ...shown, transition: { duration: reduce ? 0.001 : 0.32, ease: SPRING } }}
        exit={{ ...leave, transition: { duration: reduce ? 0.001 : 0.24, ease: OUT } }}
      >
        <span className="grade-grip" aria-hidden="true" />
        <h2 id={titleId} className="grade-sheet-title">
          학년 바꾸기
        </h2>
        <p className="grade-sheet-note">{gradeSheetNote(grade)}</p>
        <GradePicker value={selected} current={grade} ariaLabel="학년" enter onChange={setSelected} />
        <motion.div
          key={changed ? selected : 'same'}
          className="grade-sheet-go"
          initial={changed && !reduce ? { scale: 1 } : false}
          animate={changed && !reduce ? { scale: [1, 1.06, 1] } : { scale: 1 }}
          transition={{ duration: 0.28, ease: SPRING }}
        >
          <Button
            className="grade-sheet-change"
            data-testid="grade-change"
            disabled={!changed}
            onClick={() => {
              onChange(selected);
            }}
          >
            바꾸기
          </Button>
        </motion.div>
        <Button variant="text" className="grade-sheet-cancel" data-testid="grade-cancel" onClick={onCancel}>
          그만두기
        </Button>
        <p className="grade-sheet-kept">{gradeKeptNote(grade)}</p>
      </motion.div>
    </motion.div>
  );
}

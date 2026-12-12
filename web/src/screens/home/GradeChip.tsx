import { AnimatePresence, motion, useAnimate, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, type Ref } from 'react';
import { Icon } from '../../components/Icon';
import { gradeLabel, type Grade } from '../../lib/grade';
import { gradeChipName } from '../../lib/gradeCopy';
import { useSound } from '../../sound/soundContext';
import './GradeChip.css';

interface GradeChipProps {
  grade: Grade;
  /** The grade question is open: the chip gets a thick ring ("change it here"). */
  highlight?: boolean;
  onPress: () => void;
  ref?: Ref<HTMLButtonElement>;
}

const SPRING: [number, number, number, number] = [0.34, 1.56, 0.64, 1];
const OUT: [number, number, number, number] = [0.22, 1, 0.36, 1];

/** "3학년" chip under the nickname (grade-screens.md 2절): 56px touch button around a 44px face; opens the grade sheet. */
export function GradeChip({ grade, highlight = false, onPress, ref }: GradeChipProps) {
  const { play } = useSound();
  const reduceMotion = useReducedMotion() ?? false;
  const [faceScope, animateFace] = useAnimate<HTMLSpanElement>();
  const previous = useRef(grade);

  // A new grade: the whole chip swells once (the digit swap is below).
  useEffect(() => {
    if (previous.current === grade) return;
    previous.current = grade;
    if (!reduceMotion) void animateFace(faceScope.current, { scale: [1, 1.12, 1] }, { duration: 0.28, ease: SPRING });
  }, [grade, reduceMotion, animateFace, faceScope]);

  return (
    <motion.button
      ref={ref}
      type="button"
      className="grade-chip"
      data-testid="grade-chip"
      data-highlight={highlight}
      aria-label={gradeChipName(grade)}
      aria-haspopup="dialog"
      onClick={() => {
        play('tap');
        onPress();
      }}
    >
      <span ref={faceScope} className="grade-chip-face">
        <span className="grade-chip-text">
          <AnimatePresence initial={false} mode="popLayout">
            <motion.span
              key={grade}
              className="grade-chip-label"
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: OUT } }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -8, transition: { duration: 0.2, ease: OUT } }}
            >
              {gradeLabel(grade)}
            </motion.span>
          </AnimatePresence>
        </span>
        <Icon name="chevron-down" size={20} />
      </span>
    </motion.button>
  );
}

import { motion, useReducedMotion } from 'framer-motion';
import { useRef, type KeyboardEvent } from 'react';
import { GRADES, gradeLabel, type Grade } from '../../lib/grade';
import { BOUNCE_TIMING, PICK_SCALE } from '../../lib/motion';
import { useSound } from '../../sound/soundContext';
import './GradePicker.css';

function CheckMark() {
  return (
    <svg
      className="grade-option-check"
      viewBox="0 0 24 24"
      width="20"
      height="20"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}

interface GradePickerProps {
  value: Grade | null;
  onChange: (grade: Grade) => void;
  labelledBy?: string;
  ariaLabel?: string;
  describedBy?: string;
  /** Grade the child has now: gets a "지금" mark (grade-change sheet only). */
  current?: Grade;
  /** The six buttons pop in one after another (grade-change sheet only). */
  enter?: boolean;
}

/** Radio group of the six grades, 2 columns x 3 rows (arrow keys move and select, like native radios). */
export function GradePicker({ value, onChange, labelledBy, ariaLabel, describedBy, current, enter = false }: GradePickerProps) {
  const { play } = useSound();
  const reduceMotion = useReducedMotion() ?? false;
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const focusIndex = value === null ? 0 : GRADES.indexOf(value);

  const pick = (grade: Grade) => {
    play('tap');
    onChange(grade);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    const active = refs.current.findIndex((el) => el === document.activeElement);
    const from = active === -1 ? focusIndex : active;
    const next = (from + step + GRADES.length) % GRADES.length;
    const grade = GRADES[next];
    if (grade === undefined) return;
    refs.current[next]?.focus();
    pick(grade);
  };

  return (
    <div
      className="grade-options"
      role="radiogroup"
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : ariaLabel}
      aria-describedby={describedBy}
      aria-required="true"
      onKeyDown={onKeyDown}
    >
      {GRADES.map((g, i) => {
        const checked = g === value;
        return (
          <motion.div
            key={g}
            className="grade-cell"
            initial={enter && !reduceMotion ? { opacity: 0, scale: 0.9 } : false}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.24, delay: enter ? 0.12 + i * 0.04 : 0 }}
          >
            <motion.button
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={i === focusIndex ? 0 : -1}
              className="grade-option"
              data-grade-option={g}
              animate={checked && !reduceMotion ? { scale: PICK_SCALE } : { scale: 1 }}
              transition={BOUNCE_TIMING}
              onClick={() => {
                pick(g);
              }}
            >
              {checked && <CheckMark />}
              {gradeLabel(g)}
            </motion.button>
            {g === current ? (
              <span className="grade-now" aria-hidden="true">
                지금
              </span>
            ) : null}
          </motion.div>
        );
      })}
    </div>
  );
}

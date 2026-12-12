import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addStars, filledSlots } from '../lib/score';
import { Button } from './Button';
import { StarIcon } from './StarIcon';

const SLOTS = 5;
const FLY_SIZE = 72;

interface Flight {
  id: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

function center(el: Element): { x: number; y: number } {
  const r = el.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
}

/** Score board + star slots + a button that awards a star with a flying-star effect. */
export function StarCollector() {
  const reduceMotion = useReducedMotion() ?? false;
  const [score, setScore] = useState(0);
  const [flights, setFlights] = useState<Flight[]>([]);
  const nextId = useRef(0);
  const buttonRef = useRef<HTMLDivElement>(null);
  const targetRef = useRef<HTMLSpanElement>(null);

  const award = () => {
    const from = buttonRef.current;
    const to = targetRef.current;
    if (reduceMotion || !from || !to) {
      setScore((s) => addStars(s, 1));
      return;
    }
    nextId.current += 1;
    setFlights((f) => [...f, { id: nextId.current, from: center(from), to: center(to) }]);
  };

  const land = (id: number) => {
    setFlights((f) => f.filter((x) => x.id !== id));
    setScore((s) => addStars(s, 1));
  };

  const filled = filledSlots(score, SLOTS);

  return (
    <div className="star-collector">
      <p className="scoreboard" aria-live="polite">
        <span ref={targetRef}>
          <StarIcon filled size={24} />
        </span>
        <span className="sr-only">별 점수</span>
        <motion.span
          key={score}
          className="scoreboard-value"
          data-testid="star-score"
          initial={reduceMotion || score === 0 ? false : { scale: 1 }}
          animate={reduceMotion || score === 0 ? {} : { scale: [1, 1.25, 1] }}
          transition={{ duration: 0.28, ease: [0.34, 1.56, 0.64, 1] }}
        >
          {score}
        </motion.span>
      </p>
      <ul className="star-slots" aria-label={`별 ${SLOTS}개 중 ${filled}개 모음`}>
        {Array.from({ length: SLOTS }, (_, i) => (
          <li key={i} className="star-slot">
            <StarIcon filled={i < filled} />
          </li>
        ))}
      </ul>
      <div ref={buttonRef}>
        <Button onClick={award} sound="correct">
          별 받기
        </Button>
      </div>
      {createPortal(
        <AnimatePresence>
          {flights.map((f) => (
            <motion.div
              key={f.id}
              className="flying-star"
              data-testid="flying-star"
              initial={{ x: f.from.x - FLY_SIZE / 2, y: f.from.y - FLY_SIZE / 2, scale: 0 }}
              animate={{
                x: [f.from.x - FLY_SIZE / 2, f.from.x - FLY_SIZE / 2, f.to.x - FLY_SIZE / 2],
                y: [f.from.y - FLY_SIZE / 2, f.from.y - FLY_SIZE / 2 - 40, f.to.y - FLY_SIZE / 2],
                scale: [0, 1.3, 0.33],
              }}
              transition={{ duration: 0.7, times: [0, 0.29, 1], ease: [0.65, 0, 0.35, 1] }}
              onAnimationComplete={() => {
                land(f.id);
              }}
            >
              <StarIcon filled size={FLY_SIZE} />
            </motion.div>
          ))}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
}

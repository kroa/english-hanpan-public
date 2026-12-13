import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Companion } from '../../companion/Companion';
import { CompanionSays } from '../../companion/CompanionSays';
import { companionExpression, type CompanionScene } from '../../lib/companion/expression';
import { visitTrigger } from '../../lib/companion/lines';
import { companionPlan } from '../../lib/companion/unlock';
import { companionVisible } from '../../lib/companion/access';
import { COMPANION_COPY } from '../../lib/companion/copy';
import type { AgeBand } from '../../lib/ageBand';

/** Whole scene length. Tap anywhere to skip (spec 7-3: 1~2 seconds). */
export const VISIT_MS = 1800;
const REDUCED_MS = 1400;

/**
 * First-visit scene: the dog knocks, comes in happy, ends cheering. One button covers the screen so a tap skips it.
 * Under prefers-reduced-motion nothing moves; the dog just appears for a moment. Renders nothing for elementary bands.
 */
export function CompanionVisit({ band, open, onDone, firstVisit = true }: { readonly band: AgeBand; readonly open: boolean; readonly onDone: () => void; readonly firstVisit?: boolean }) {
  const reduceMotion = useReducedMotion() ?? false;
  const [scene, setScene] = useState<CompanionScene>('knock');
  // Rules live in lib (ADR 0023 3절): the face follows the scene; a visit never shows a sleepy or sad face.
  const expression = companionExpression({ plan: companionPlan(band, 100000), scene, hour: 12 });
  const doneRef = useRef(onDone);
  useEffect(() => {
    doneRef.current = onDone;
  });
  const gate = companionVisible(band) && open;

  useEffect(() => {
    if (!gate) return undefined;
    const toHappy = window.setTimeout(() => {
      setScene('visit');
    }, reduceMotion ? 400 : 700);
    const toCheer = window.setTimeout(() => {
      setScene('levelUp');
    }, reduceMotion ? 900 : 1250);
    const end = window.setTimeout(() => {
      doneRef.current();
    }, reduceMotion ? REDUCED_MS : VISIT_MS);
    return () => {
      setScene('knock');
      window.clearTimeout(toHappy);
      window.clearTimeout(toCheer);
      window.clearTimeout(end);
    };
  }, [gate, reduceMotion]);

  if (!companionVisible(band)) return null;
  return createPortal(
    <AnimatePresence>
      {gate ? (
        <motion.div
          className="companion-visit"
          data-testid="companion-visit"
          role="dialog"
          aria-modal="true"
          aria-label={COMPANION_COPY.visit}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1, transition: { duration: 0.18 } }}
          exit={{ opacity: 0, transition: { duration: 0.18 } }}
        >
          <button
            type="button"
            className="companion-visit-skip"
            data-testid="companion-visit-skip"
            aria-label={`${COMPANION_COPY.visit} ${COMPANION_COPY.skip}`}
            onClick={() => {
              onDone();
            }}
          >
            <motion.span
              className="companion-visit-dog"
              {...(reduceMotion
                ? {}
                : {
                    initial: { x: 120, opacity: 0, scale: 0.9 },
                    animate: { x: 0, opacity: 1, scale: 1, transition: { type: 'spring', stiffness: 220, damping: 16, delay: 0.1 } },
                  })}
            >
              <Companion expression={expression} size="100%" />
            </motion.span>
            <span className="companion-visit-text">
              {scene === 'knock' ? COMPANION_COPY.knock : COMPANION_COPY.visit}
            </span>
            <span className="companion-visit-hint" aria-hidden="true">
              {COMPANION_COPY.skip}
            </span>
          </button>
          {scene !== 'knock' ? (
            <div className="companion-visit-line">
              <CompanionSays trigger={visitTrigger(firstVisit)} seed={firstVisit ? 0 : 1} />
            </div>
          ) : null}
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body,
  );
}

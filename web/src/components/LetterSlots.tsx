import { motion, useReducedMotion } from 'framer-motion';
import './LetterSlots.css';

interface LetterSlotsProps {
  /** The word's letters. */
  letters: readonly string[];
  /** Letters already in place (from the front). */
  prefilled: number;
  /** Letter placed in each blank, in blank order; null = empty. */
  placed: readonly (string | null)[];
  /** The whole word is right: the slots do a small wave. */
  done?: boolean;
  /** The answer was shown (revealed): same wave, calmer colours. */
  revealed?: boolean;
  /** Blanks (blank order) holding a wrong letter: lavender and a small sway (dictation). */
  wrong?: readonly number[];
  /** Blanks a hint fixed: mint tint, not removable (dictation). */
  locked?: readonly boolean[];
  /** Change the key to nudge the empty blanks once ("확인" with blanks left, dictation). */
  nudgeKey?: number;
  /** Tile mode (dictation): a filled blank is a button that gives its letter back. */
  onSlot?: (blank: number) => void;
}

/**
 * The word as letter slots (spelling-game.md 4절, spelling-dictation.md 2절): prefilled letters are mint, placed letters
 * have an ink border, the next blank has a ring. Tiles are placed by tapping a tile; only with `onSlot` (dictation tile mode) a filled blank can be tapped to give its tile back.
 */
export function LetterSlots({ letters, prefilled, placed, done = false, revealed = false, wrong = [], locked = [], nudgeKey = 0, onSlot }: LetterSlotsProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const next = placed.findIndex((p) => p === null);
  return (
    <div
      className="letter-slots"
      data-testid="letter-slots"
      data-count={letters.length}
      data-done={done}
      role={onSlot ? 'group' : 'img'}
      aria-label={`${String(letters.length)}글자 단어 칸`}
    >
      {letters.map((letter, i) => {
        const blank = i - prefilled;
        const isPre = blank < 0;
        const value = isPre ? letter : (placed[blank] ?? null);
        const state = isPre ? 'prefilled' : value !== null ? 'filled' : blank === next ? 'next' : 'empty';
        const isWrong = !isPre && wrong.includes(blank);
        const isLocked = !isPre && locked[blank] === true;
        const removable = onSlot !== undefined && !isPre && value !== null && !isLocked && !done && !revealed && wrong.length === 0;
        const nudge = nudgeKey > 0 && !isPre && value === null && !reduceMotion;
        const common = {
          className: 'letter-slot',
          'data-testid': 'letter-slot',
          'data-state': isWrong ? 'wrong' : isLocked ? 'locked' : state,
          'data-revealed': revealed && !isPre,
          animate:
            isWrong && !reduceMotion
              ? { x: [0, -7, 7, -7, 7, 0], y: 0 }
              : nudge
                ? { x: [0, -4, 4, -4, 4, 0], y: 0 }
                : done && !reduceMotion
                  ? { x: 0, y: [0, -6, 0] }
                  : { x: 0, y: 0 },
          transition:
            isWrong && !reduceMotion
              ? { duration: 0.5, ease: [0.65, 0, 0.35, 1] as const }
              : nudge
                ? { duration: 0.3, ease: [0.65, 0, 0.35, 1] as const }
                : { duration: 0.28, delay: done ? i * 0.04 : 0, ease: [0.34, 1.56, 0.64, 1] as const },
        };
        const letterEl =
          value !== null ? (
            <motion.span
              key={`${value}-${String(blank)}`}
              className="letter-slot-letter"
              initial={reduceMotion || isPre ? false : { scale: 0.8 }}
              animate={{ scale: 1 }}
              transition={{ duration: 0.24, ease: [0.34, 1.56, 0.64, 1] }}
            >
              {value}
            </motion.span>
          ) : null;
        // Keys: a nudge or a wrong sway restarts when its key changes; plain slots keep their place.
        return removable ? (
          <motion.button
            key={`b${String(i)}`}
            type="button"
            {...common}
            aria-label={`${value}, 빼기`}
            onClick={() => {
              onSlot(blank);
            }}
          >
            {letterEl}
          </motion.button>
        ) : (
          <motion.span key={`s${String(i)}-${String(nudge ? nudgeKey : 0)}`} {...common}>
            {letterEl}
          </motion.span>
        );
      })}
    </div>
  );
}

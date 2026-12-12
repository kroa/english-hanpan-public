import { AnimatePresence, motion } from 'framer-motion';
import './WordSlot.css';

interface WordSlotProps {
  /** English word to show, or null to keep the slot empty (its height is always reserved). */
  word: string | null;
  meaning?: string | null;
  /** Reading mode: the word is the question, shown full size. */
  reading?: boolean;
  /** Changing this pulses the word once (speaker tapped in reading mode). */
  pulseKey?: number;
}

/** Fixed-height slot under the speaker: the word in reading mode or after an answer. Layout never jumps. */
export function WordSlot({ word, meaning = null, reading = false, pulseKey = 0 }: WordSlotProps) {
  const long = word !== null && word.length > 8;
  return (
    <div className={`word-slot${reading ? ' word-slot--reading' : ''}`} data-testid="word-slot" aria-live="polite">
      <AnimatePresence initial={false}>
        {word !== null ? (
          <motion.div
            key={word}
            className="word-slot-inner"
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } }}
            exit={{ opacity: 0, transition: { duration: 0.12 } }}
          >
            <span key={pulseKey} className={`word-slot-word${long ? ' word-slot-word--long' : ''}`} lang="en">
              {word}
            </span>
            {meaning ? <span className="word-slot-meaning">{meaning}</span> : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  );
}

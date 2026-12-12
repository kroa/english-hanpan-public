import { motion } from 'framer-motion';
import './SpeechBubble.css';

interface SpeechBubbleProps {
  text: string;
  /** A smaller second line (e.g. the reading-mode notice's "Chrome이나 삼성 인터넷에서 열면 소리가 나요"). */
  hint?: string | undefined;
  testId?: string;
  /** Extra class on the bubble (a parent can pin it somewhere and flip the tail). */
  className?: string | undefined;
  /** When set, the whole bubble is a button (tap, Enter or Space) that closes it at once. */
  onDismiss?: (() => void) | undefined;
}

const ENTER = { opacity: 1, scale: 1, transition: { duration: 0.28, ease: [0.34, 1.56, 0.64, 1] } } as const;
/** The same 0.16s fade for a timed close and a tapped close (AnimatePresence in the parent). */
const EXIT = { opacity: 0, transition: { duration: 0.16 } } as const;

/** Mascot speech bubble with a tail on the left. Parent wraps it in AnimatePresence to fade it out. */
export function SpeechBubble({ text, hint, testId, className, onDismiss }: SpeechBubbleProps) {
  const content = (
    <>
      {hint ? <span className="speech-bubble-text">{text}</span> : text}
      {hint ? (
        <span className="speech-bubble-hint" data-testid={testId ? `${testId}-hint` : undefined}>
          {hint}
        </span>
      ) : null}
    </>
  );
  if (onDismiss) {
    return (
      <motion.button
        type="button"
        className={`speech-bubble speech-bubble--button${className ? ` ${className}` : ''}`}
        data-testid={testId}
        aria-description="누르면 닫혀요"
        initial={{ opacity: 0, scale: 0.8 }}
        animate={ENTER}
        exit={EXIT}
        whileTap={{ scale: 0.97 }}
        onClick={onDismiss}
      >
        {content}
      </motion.button>
    );
  }
  return (
    <motion.p className={`speech-bubble${className ? ` ${className}` : ''}`} data-testid={testId} initial={{ opacity: 0, scale: 0.8 }} animate={ENTER} exit={EXIT}>
      {content}
    </motion.p>
  );
}

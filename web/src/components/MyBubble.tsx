import { motion } from 'framer-motion';
import './MyBubble.css';

interface MyBubbleProps {
  text: string;
  /** Korean meaning while "뜻" is on (3~6학년). */
  meaning?: string | null;
}

/** The child's own line, right-aligned (conversation-screens.md 3-1 "내 말풍선"). Parent wraps it in AnimatePresence. */
export function MyBubble({ text, meaning = null }: MyBubbleProps) {
  return (
    <motion.p
      className="my-bubble"
      data-testid="my-bubble"
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: [0.22, 1, 0.36, 1] } }}
      exit={{ opacity: 0, x: -16, transition: { duration: 0.16 } }}
    >
      <span className="my-bubble-en" lang="en">
        {text}
      </span>
      {meaning ? <span className="my-bubble-ko">{meaning}</span> : null}
    </motion.p>
  );
}

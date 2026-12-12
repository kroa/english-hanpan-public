import { motion, useReducedMotion } from 'framer-motion';
import type { ReactNode } from 'react';
import { Mascot, type MascotExpression } from '../../components/Mascot';
import './TalkChat.css';

/** Pieces of the chat view (T120, 시안 talk-3 B안). Fixed lines only; the child's side shows the nickname's first letter. */

/** One message row. It pops in once when it is added; a row keeps its key when the live bubble turns into history. */
export function ChatRow({ side, children }: { side: 'mongle' | 'kid'; children: ReactNode }) {
  const reduceMotion = useReducedMotion() ?? false;
  return (
    <motion.div
      className={`talk-row talk-row--${side}`}
      initial={reduceMotion ? false : { opacity: 0, scale: 0.7, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 420, damping: 22 }}
      style={{ transformOrigin: side === 'mongle' ? 'left bottom' : 'right bottom' }}
    >
      {children}
    </motion.div>
  );
}

/** Round Mongle picture beside a bubble (a still one for history; the live one wraps the animated mascot). */
export function MongleAvatar({ expression = 'default', children }: { expression?: MascotExpression; children?: ReactNode }) {
  return (
    <span className="talk-avatar" aria-hidden={children ? undefined : 'true'}>
      {children ?? <Mascot expression={expression} size="var(--talk-av)" idle={false} />}
    </span>
  );
}

export function KidAvatar({ initial }: { initial: string }) {
  return (
    <span className="talk-kid-av" aria-hidden="true">
      {initial}
    </span>
  );
}

/** A finished Mongle line (not tappable). */
export function PastBubble({ en, ko }: { en: string; ko: string | null }) {
  return (
    <div className="talk-bubble-inner talk-bubble-inner--past">
      <span className="talk-bubble-en" lang="en">
        {en}
      </span>
      {ko ? <span className="talk-bubble-ko">{ko}</span> : null}
    </div>
  );
}

/** The child's line: coral bubble on the right. */
export function KidBubble({ en, ko, testId }: { en: string; ko: string | null; testId?: string }) {
  return (
    <p className="talk-kid-bubble" data-testid={testId}>
      <span className="talk-kid-en" lang="en">
        {en}
      </span>
      {ko ? <span className="talk-kid-ko">{ko}</span> : null}
    </p>
  );
}

/** "Mongle is typing": three dots (transform/opacity only). */
export function TypingBubble() {
  return (
    <div className="talk-typing" data-testid="talk-typing" aria-hidden="true">
      <i />
      <i />
      <i />
    </div>
  );
}

import { motion, useReducedMotion } from 'framer-motion';
import { usePress } from '../../hooks/usePress';
import type { OrderQuestion } from '../../lib/game/courseQuestions';

export type OrderState = 'idle' | 'wrong' | 'correct' | 'reveal';

function Chip({ text, testId, disabled, onPress, label }: { text: string; testId: string; disabled: boolean; onPress: () => void; label?: string }) {
  const { pressed, handlers } = usePress(disabled);
  return (
    <button
      {...handlers}
      type="button"
      className="order-chip"
      data-testid={testId}
      data-pressed={pressed ? 'true' : undefined}
      aria-disabled={disabled ? 'true' : undefined}
      aria-label={label}
      onClick={() => {
        if (!disabled) onPress();
      }}
    >
      {text}
    </button>
  );
}

interface OrderBoardProps {
  question: OrderQuestion;
  /** Chip ids in the order the child placed them (or the right order while the answer is shown). */
  picked: readonly number[];
  state: OrderState;
  locked: boolean;
  onPick: (id: number) => void;
  onUnpick: (id: number) => void;
}

/** Sentence order: the line on top holds the placed words, the bank below holds the rest. A wrong line sways and returns the words. */
export function OrderBoard({ question, picked, state, locked, onPick, onUnpick }: OrderBoardProps) {
  const reduce = useReducedMotion() ?? false;
  const textOf = (id: number): string => question.chips.find((c) => c.id === id)?.text ?? '';
  const bank = question.chips.filter((c) => !picked.includes(c.id));
  return (
    <div className="order" data-testid="order-board" data-state={state}>
      <motion.ol
        className={`order-line order-line--${state}`}
        data-testid="order-line"
        aria-label="만든 문장"
        animate={state === 'wrong' && !reduce ? { x: [0, -8, 8, -6, 6, 0] } : { x: 0 }}
        transition={{ duration: 0.4 }}
      >
        {picked.length === 0 ? <li className="order-empty">단어를 순서대로 눌러요</li> : null}
        {picked.map((id) => (
          <li key={id} className="order-slot">
            <Chip text={textOf(id)} testId="order-placed" disabled={locked} onPress={() => { onUnpick(id); }} label={`${textOf(id)} 빼기`} />
          </li>
        ))}
      </motion.ol>
      <ul className="order-bank" data-testid="order-bank" aria-label="단어 칩">
        {bank.map((c, i) => (
          <motion.li key={c.id} className="order-slot" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} transition={{ duration: 0.22, delay: i * 0.03 }}>
            <Chip text={c.text} testId="order-chip" disabled={locked} onPress={() => { onPick(c.id); }} />
          </motion.li>
        ))}
      </ul>
    </div>
  );
}

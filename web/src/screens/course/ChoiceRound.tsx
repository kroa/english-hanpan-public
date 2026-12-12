import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { ProgressDots, type DotStatus } from '../../components/ProgressDots';
import { SpeakerButton } from '../../components/SpeakerButton';
import { usePress } from '../../hooks/usePress';
import { isCorrectChoice, type ChoiceQuestion } from '../../lib/game/choice';
import type { QuestionResult } from '../../lib/game/round';
import { WORD_SPEECH_RATE } from '../../lib/speech';
import { useSound } from '../../sound/soundContext';
import { useSpeech } from '../../sound/speechContext';

/** After a right answer / a revealed answer the next question comes this much later (event timers only). */
const NEXT_MS = 650;
const REVEAL_MS = 1200;
/** The second wrong tap shows the answer, like the other games (no punishment). */
const REVEAL_AT_WRONG = 2;

type OptionState = 'idle' | 'correct' | 'wrong' | 'reveal';

function Option({ text, state, locked, index, onPress }: { text: string; state: OptionState; locked: boolean; index: number; onPress: () => void }) {
  const disabled = locked || state === 'wrong';
  const { pressed, handlers } = usePress(disabled);
  const reduce = useReducedMotion() ?? false;
  return (
    <motion.div
      className="unit-opt-shell"
      initial={{ opacity: 0, y: 16 }}
      animate={state === 'wrong' && !reduce ? { opacity: 1, y: 0, x: [0, -8, 8, -6, 6, 0] } : { opacity: 1, y: 0 }}
      transition={state === 'wrong' ? { duration: 0.4 } : { duration: 0.26, delay: index * 0.06, ease: [0.34, 1.56, 0.64, 1] }}
    >
      <button
        {...handlers}
        type="button"
        className={`unit-opt unit-opt--${state}`}
        data-testid="unit-option"
        data-state={state}
        data-pressed={pressed ? 'true' : undefined}
        aria-disabled={disabled ? 'true' : undefined}
        onClick={() => {
          if (!disabled) onPress();
        }}
      >
        {text}
      </button>
    </motion.div>
  );
}

interface ChoiceRoundProps {
  questions: readonly ChoiceQuestion[];
  onFinish: (results: readonly QuestionResult[]) => void;
}

/** One unit round of letter-based 4-choice questions. Correct: spring pop; wrong: gentle sway, the option stays greyed. */
export function ChoiceRound({ questions, onFinish }: ChoiceRoundProps) {
  const { play } = useSound();
  const speech = useSpeech();
  const [index, setIndex] = useState(0);
  const [wrong, setWrong] = useState<readonly number[]>([]);
  const [solved, setSolved] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<readonly QuestionResult[]>([]);
  const timer = useRef<number | null>(null);
  const finished = useRef(false);

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      speech.cancel();
    },
    // unmount only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const question = questions[index];
  if (!question) return null;
  const locked = solved !== null || revealed;
  const statuses: DotStatus[] = questions.map((_, i) => {
    if (i === index) return 'current';
    const r = results[i];
    return r === undefined ? 'todo' : r.firstTry ? 'correct' : 'revealed';
  });

  const advance = (result: QuestionResult, delay: number) => {
    const all = [...results, result];
    setResults(all);
    timer.current = window.setTimeout(() => {
      if (index + 1 >= questions.length) {
        if (!finished.current) {
          finished.current = true;
          onFinish(all);
        }
        return;
      }
      setIndex(index + 1);
      setWrong([]);
      setSolved(null);
      setRevealed(false);
    }, delay);
  };
  const base = (correct: boolean, wrongTaps: number): QuestionResult => ({
    ...(question.kind === 'sentence-en-ko' ? { sentenceId: question.itemId } : { wordId: question.itemId }),
    correct,
    firstTry: correct && wrongTaps === 0,
    wrongTaps,
  });
  const press = (i: number) => {
    if (isCorrectChoice(question, i)) {
      play('correct');
      setSolved(i);
      advance(base(true, wrong.length), NEXT_MS);
      return;
    }
    play('retry');
    const next = [...wrong, i];
    setWrong(next);
    if (next.length >= REVEAL_AT_WRONG) {
      setRevealed(true);
      advance(base(false, next.length), REVEAL_MS);
    }
  };
  const say = () => {
    if (question.speak) void speech.speak(question.speak, question.kind === 'sentence-en-ko' ? 'normal' : WORD_SPEECH_RATE[6]);
  };
  const stateOf = (i: number): OptionState => {
    if (solved === i) return 'correct';
    if (revealed && i === question.answer) return 'reveal';
    return wrong.includes(i) ? 'wrong' : 'idle';
  };
  const hint = question.kind === 'word-ko-en' ? '알맞은 영어를 골라요' : question.kind === 'word-en-ko' ? '알맞은 뜻을 골라요' : '문장의 뜻을 골라요';

  return (
    <section className="unit-quiz" data-testid="unit-quiz" aria-labelledby="unit-prompt">
      <ProgressDots statuses={statuses} current={index} />
      <p className="unit-hint">{hint}</p>
      <div className="unit-prompt-row">
        <h2 id="unit-prompt" className={`unit-prompt${question.kind === 'sentence-en-ko' ? ' unit-prompt--sentence' : ''}`} data-testid="unit-prompt">
          {question.prompt}
        </h2>
        {question.speak ? <SpeakerButton onPress={say} pulseKey={0} label="영어 듣기" /> : null}
      </div>
      <div className="unit-options" role="group" aria-label="보기">
        {question.options.map((text, i) => (
          <Option key={`${question.id}:${String(i)}`} text={text} state={stateOf(i)} locked={locked} index={i} onPress={() => { press(i); }} />
        ))}
      </div>
    </section>
  );
}

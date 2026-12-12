import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { ProgressDots, type DotStatus } from '../../components/ProgressDots';
import { SpeakerButton } from '../../components/SpeakerButton';
import { usePress } from '../../hooks/usePress';
import { isCorrectChoice } from '../../lib/game/choice';
import { isOrderCorrect, orderAnswerIds, type UnitQuestion } from '../../lib/game/courseQuestions';
import type { QuestionResult } from '../../lib/game/round';
import { WORD_SPEECH_RATE } from '../../lib/speech';
import { useSound } from '../../sound/soundContext';
import { useSpeech } from '../../sound/speechContext';
import { OrderBoard, type OrderState } from './OrderBoard';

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
  questions: readonly UnitQuestion[];
  onFinish: (results: readonly QuestionResult[]) => void;
}

/** One unit round: 4-choice, listen-and-pick, fill-in-the-blank and sentence-order questions. Correct: spring pop; wrong: gentle sway, the option stays greyed. */
export function ChoiceRound({ questions, onFinish }: ChoiceRoundProps) {
  const { play } = useSound();
  const speech = useSpeech();
  const [index, setIndex] = useState(0);
  const [wrong, setWrong] = useState<readonly number[]>([]);
  const [solved, setSolved] = useState<number | null>(null);
  const [revealed, setRevealed] = useState(false);
  const [results, setResults] = useState<readonly QuestionResult[]>([]);
  const [picked, setPicked] = useState<readonly number[]>([]);
  const [orderWrong, setOrderWrong] = useState(false);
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
  const listenWord = question?.kind === 'listen-word' ? question.speak : undefined;
  useEffect(() => {
    // The word is read once when the question appears; the speaker button plays it again.
    if (listenWord) void speech.speak(listenWord, WORD_SPEECH_RATE[6]);
    // speak only when the question changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listenWord, index]);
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
      setPicked([]);
      setOrderWrong(false);
      setWrong([]);
      setSolved(null);
      setRevealed(false);
    }, delay);
  };
  const base = (correct: boolean, wrongTaps: number): QuestionResult => ({
    ...(question.itemType === 'sentence' ? { sentenceId: question.itemId } : { wordId: question.itemId }),
    correct,
    firstTry: correct && wrongTaps === 0,
    wrongTaps,
  });
  const finishOrder = (ids: readonly number[]) => {
    if (question.kind !== 'order') return;
    if (isOrderCorrect(question, ids)) {
      play('correct');
      setSolved(0);
      void speech.speak(question.speak, 'normal');
      advance(base(true, wrong.length), NEXT_MS + 600);
      return;
    }
    play('retry');
    const next = [...wrong, -1];
    setWrong(next);
    if (next.length >= REVEAL_AT_WRONG) {
      setRevealed(true);
      setPicked(orderAnswerIds(question));
      advance(base(false, next.length), REVEAL_MS + 600);
      return;
    }
    setOrderWrong(true);
    timer.current = window.setTimeout(() => {
      setPicked([]);
      setOrderWrong(false);
    }, 700);
  };
  const pickChip = (id: number) => {
    if (question.kind !== 'order' || locked || orderWrong || picked.includes(id)) return;
    const ids = [...picked, id];
    setPicked(ids);
    if (ids.length === question.chips.length) finishOrder(ids);
  };
  const unpickChip = (id: number) => {
    if (locked || orderWrong) return;
    setPicked(picked.filter((x) => x !== id));
  };
  const press = (i: number) => {
    if (question.kind === 'order') return;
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
    if (question.speak) void speech.speak(question.speak, question.kind === 'sentence-en-ko' || question.kind === 'order' ? 'normal' : WORD_SPEECH_RATE[6]);
  };
  const stateOf = (i: number): OptionState => {
    if (question.kind === 'order') return 'idle';
    if (solved === i) return 'correct';
    if (revealed && i === question.answer) return 'reveal';
    return wrong.includes(i) ? 'wrong' : 'idle';
  };
  const hint = HINTS[question.kind];
  const readAsText = question.kind === 'listen-word' && speech.readingMode;
  const promptText = readAsText ? question.speak ?? question.prompt : question.prompt;
  const promptClass = question.kind === 'sentence-en-ko' || question.kind === 'order' ? ' unit-prompt--sentence' : question.kind === 'fill-blank' ? ' unit-prompt--blank' : '';
  const orderState: OrderState = solved !== null ? 'correct' : revealed ? 'reveal' : orderWrong ? 'wrong' : 'idle';

  return (
    <section className="unit-quiz" data-testid="unit-quiz" data-kind={question.kind} aria-labelledby="unit-prompt">
      <ProgressDots statuses={statuses} current={index} />
      <p className="unit-hint">{hint}</p>
      <div className="unit-prompt-row">
        <h2 id="unit-prompt" className={`unit-prompt${promptClass}`} data-testid="unit-prompt">
          {promptText}
        </h2>
        {question.speak && (question.kind !== 'order' || solved !== null || revealed) ? <SpeakerButton onPress={say} pulseKey={0} label="영어 듣기" /> : null}
      </div>
      {question.kind === 'fill-blank' && question.hint ? <p className="unit-hint-ko" data-testid="unit-hint-ko">{question.hint}</p> : null}
      {question.kind === 'order' ? (
        <OrderBoard question={question} picked={picked} state={orderState} locked={locked} onPick={pickChip} onUnpick={unpickChip} />
      ) : (
        <div className="unit-options" role="group" aria-label="보기">
          {question.options.map((text, i) => (
            <Option key={`${question.id}:${String(i)}`} text={text} state={stateOf(i)} locked={locked} index={i} onPress={() => { press(i); }} />
          ))}
        </div>
      )}
    </section>
  );
}

const HINTS: Readonly<Record<UnitQuestion['kind'], string>> = {
  'word-ko-en': '알맞은 영어를 골라요',
  'word-en-ko': '알맞은 뜻을 골라요',
  'sentence-en-ko': '문장의 뜻을 골라요',
  'listen-word': '들은 단어를 골라요',
  'fill-blank': '빈칸에 알맞은 단어를 골라요',
  order: '단어를 순서대로 눌러 문장을 만들어요',
};

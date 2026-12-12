import type { ReactNode } from 'react';
import { Icon, type IconName } from '../../../components/Icon';
import { InkView } from '../../../components/notebook/InkView';
import { NotebookPaper } from '../../../components/notebook/NotebookPaper';
import type { DictationSentence } from '../../../data/dictationSchema';
import type { SelfCheck } from '../../../lib/game/dictationInk';
import { inkLines, notebookHeightFor, placeAnswer, type NotebookLayout } from '../../../lib/ink/guide';
import { INK_WIDTH, type Stroke } from '../../../lib/ink/types';
import { useSound } from '../../../sound/soundContext';
import { DICTATION_TEXT } from './dictationText';

/** The child's writing is shown at 0.74 of its size, so both bands fit (sentence-dictation-v2.md 8절 2번). */
export const COMPARE_ZOOM = 0.74;

interface DictationCompareProps {
  readonly layout: NotebookLayout;
  readonly sentence: DictationSentence;
  readonly strokes: readonly Stroke[];
  readonly overlay: boolean;
  /** Grade 6: capital and end mark highlighted (dictation-game.md 6-1). */
  readonly emphasize: boolean;
  readonly showPicture: boolean;
  /** Second try: "다시 쓸래요" is gone. */
  readonly secondTry: boolean;
  /** "맞았어요" was chosen and the praise is showing: the buttons wait. */
  readonly locked: boolean;
  /** Mascot line, sound row and meaning strip, above the bands (the same top as the writing step). */
  readonly top?: ReactNode;
  readonly onToggleOverlay: () => void;
  readonly onChoose: (choice: SelfCheck) => void;
}

const CHOICES: readonly { choice: SelfCheck; label: string; icon: IconName }[] = [
  { choice: 'right', label: DICTATION_TEXT.right, icon: 'check' },
  { choice: 'again', label: DICTATION_TEXT.retry, icon: 'retry' },
  { choice: 'wrong', label: DICTATION_TEXT.wrong, icon: 'bulb' },
];

function Band({ lines, layout, children, testId }: { lines: number; layout: NotebookLayout; children: ReactNode; testId: string }) {
  const viewWidth = INK_WIDTH / COMPARE_ZOOM;
  return (
    <div className="notebook-frame dictation-band-frame" data-testid={testId} data-lines={lines} style={{ aspectRatio: `${String(viewWidth)} / ${String(notebookHeightFor(layout, lines))}` }}>
      {children}
    </div>
  );
}

/**
 * The answer next to the writing (ADR 0018 8절, dictation-game.md 4-1절 5번): the answer as text on the paper, the locked
 * writing redrawn smaller from the same strokes, "겹쳐 보기", and three buttons of the same size, look and order.
 */
export function DictationCompare({
  layout,
  sentence,
  strokes,
  overlay,
  emphasize,
  showPicture,
  secondTry,
  locked,
  top,
  onToggleOverlay,
  onChoose,
}: DictationCompareProps) {
  const { play } = useSound();
  const viewWidth = INK_WIDTH / COMPARE_ZOOM;
  const mineLines = inkLines(layout, strokes);
  const apart = placeAnswer(layout, sentence, viewWidth);
  const over = placeAnswer(layout, sentence, INK_WIDTH);
  const overLines = Math.max(mineLines, over.lines);
  const choices = secondTry ? CHOICES.filter((c) => c.choice !== 'again') : CHOICES;
  const text = `${sentence.words.join(' ')}${sentence.end}`;

  return (
    <>
      <div className="dictation-sheet dictation-sheet--compare" data-testid="dictation-sheet">
        <span className="dictation-holes" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        {top}
        <p className="sr-only" data-testid="answer-text">
          {`정답: ${text}`}
        </p>
        <div className="dictation-band" data-testid="answer-band">
          <div className="dictation-band-head">
            <span className="dictation-tag dictation-tag--answer">{DICTATION_TEXT.answerTag}</span>
            {overlay ? <span className="dictation-tag dictation-tag--mine">{DICTATION_TEXT.mineTag}</span> : null}
          </div>
          {overlay ? (
            <Band lines={overLines} layout={layout} testId="overlay-band">
              <NotebookPaper layout={layout} lines={overLines} viewWidth={viewWidth} answer={{ letters: over.letters, style: 'overlay', emphasize }} />
              <InkView strokes={strokes} viewWidth={viewWidth} />
            </Band>
          ) : (
            <Band lines={apart.lines} layout={layout} testId="answer-paper">
              <NotebookPaper layout={layout} lines={apart.lines} viewWidth={viewWidth} answer={{ letters: apart.letters, style: 'print', emphasize }} />
            </Band>
          )}
        </div>
        {overlay ? null : (
          <div className="dictation-band" data-testid="mine-band">
            <div className="dictation-band-head">
              <span className="dictation-tag dictation-tag--mine">{DICTATION_TEXT.mineTag}</span>
            </div>
            <Band lines={mineLines} layout={layout} testId="mine-paper">
              <NotebookPaper layout={layout} lines={mineLines} viewWidth={viewWidth} />
              <InkView strokes={strokes} viewWidth={viewWidth} />
            </Band>
          </div>
        )}
        {showPicture ? (
          <p className="dictation-meaning" data-testid="dictation-meaning">
            <span className="dictation-meaning-emoji" role="img" aria-label="그림" data-testid="dictation-emoji">
              {sentence.emoji}
            </span>
          </p>
        ) : null}
      </div>

      <button
        type="button"
        role="switch"
        aria-checked={overlay}
        className="dictation-switch"
        data-testid="overlay-switch"
        onClick={() => {
          play('tap');
          onToggleOverlay();
        }}
      >
        {DICTATION_TEXT.overlay}
        <span className="dictation-switch-track" aria-hidden="true">
          <span className="dictation-switch-knob" />
        </span>
      </button>

      <div className="dictation-checks" role="group" aria-label="스스로 확인" data-testid="self-check" data-count={choices.length}>
        {choices.map((c) => (
          <button
            key={c.choice}
            type="button"
            className="dictation-check"
            data-testid={`check-${c.choice}`}
            aria-disabled={locked || undefined}
            onClick={() => {
              if (locked) return;
              play('tap');
              onChoose(c.choice);
            }}
          >
            <Icon name={c.icon} />
            {c.label}
          </button>
        ))}
      </div>
    </>
  );
}

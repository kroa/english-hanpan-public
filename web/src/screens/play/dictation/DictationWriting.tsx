import { useEffect, useEffectEvent, useReducer, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../../components/Button';
import { NotebookCanvas } from '../../../components/notebook/NotebookCanvas';
import { NotebookPaper, type PaperAnswer } from '../../../components/notebook/NotebookPaper';
import { NotebookTools } from '../../../components/notebook/NotebookTools';
import { useElementSize } from '../../../components/notebook/useElementSize';
import { notebookHeightFor, type NotebookLayout } from '../../../lib/ink/guide';
import { emptyInk, inkReducer } from '../../../lib/ink/ink';
import { INK_WIDTH, type Stroke } from '../../../lib/ink/types';

interface DictationWritingProps {
  readonly layout: NotebookLayout;
  /** Sets on the paper (the copy step can need more than the writing notebook). */
  readonly lines: number;
  readonly showGuide: boolean;
  readonly hints?: boolean;
  readonly glow: { readonly index: number; readonly key: number } | null;
  /** The copy step: the answer under the pencil (dotted or faint). */
  readonly answer?: PaperAnswer | null;
  /** Things above the notebook inside the paper (mascot line, listening row). */
  readonly top?: ReactNode;
  /** A small line between the top and the notebook (the copy step's "점선 위에 따라 써요" tag). */
  readonly note?: ReactNode;
  readonly actionLabel: string;
  readonly actionTestId: string;
  readonly actionVariant: 'primary' | 'secondary';
  /** Gets the strokes when the action button is pressed (the screen decides what happens). */
  readonly onAction: (strokes: readonly Stroke[]) => void;
  /** The notebook hit its point limit ("지우고 작게 써 볼까?"). */
  readonly onFull: () => void;
  /** Left-handed layout puts the tools on the right (sentence-dictation-v2.md 2절). */
  readonly leftHand?: boolean;
}

/**
 * One writing on the notebook: the paper, the canvas, the tool row and the action button. The strokes live in this
 * component's reducer only; the screen keys it by the reducer's `writeKey`, so a new sentence or "다시 쓸래요" starts empty and
 * the old strokes are gone with the component (ADR 0018 4절).
 */
export function DictationWriting({
  layout,
  lines,
  showGuide,
  hints = true,
  glow,
  answer = null,
  top,
  note,
  actionLabel,
  actionTestId,
  actionVariant,
  onAction,
  onFull,
  leftHand = false,
}: DictationWritingProps) {
  const [ink, dispatch] = useReducer(inkReducer, undefined, emptyInk);
  const [eraser, setEraser] = useState(false);
  const areaRef = useRef<HTMLDivElement>(null);
  const area = useElementSize(areaRef);
  const viewHeight = notebookHeightFor(layout, lines);

  const { full } = ink;
  const tellFull = useEffectEvent(() => {
    onFull();
  });
  useEffect(() => {
    if (full) tellFull();
  }, [full]);

  // The notebook keeps its ratio and takes the room it gets (width first, then height).
  const ratio = INK_WIDTH / viewHeight;
  const frame = area && area.width > 0 && area.height > 0 ? (() => {
    const width = Math.min(area.width, area.height * ratio);
    return { width, height: width / ratio };
  })() : null;

  return (
    <>
      <div className="dictation-sheet dictation-sheet--write" data-testid="dictation-sheet">
        <span className="dictation-holes" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        {top}
        {note}
        <div ref={areaRef} className="dictation-area" data-testid="notebook-area">
          <div
            className="notebook-frame"
            data-testid="notebook"
            data-size={layout.size}
            data-lines={lines}
            style={frame ? { width: frame.width, height: frame.height } : { width: '100%', aspectRatio: `${String(INK_WIDTH)} / ${String(viewHeight)}` }}
          >
            <NotebookPaper layout={layout} lines={lines} viewWidth={INK_WIDTH} showGuide={showGuide} hints={hints} glow={glow} answer={answer} />
            <NotebookCanvas
              viewWidth={INK_WIDTH}
              viewHeight={viewHeight}
              strokes={ink.strokes}
              eraser={eraser}
              onStroke={(points) => {
                dispatch({ type: 'add', points });
              }}
              onErase={(ids) => {
                dispatch({ type: 'erase', ids });
              }}
            />
          </div>
        </div>
      </div>
      <div className={`dictation-dock${leftHand ? ' dictation-dock--left' : ''}`}>
        <NotebookTools
          canUndo={ink.history.length > 0}
          canClear={ink.strokes.length > 0}
          eraser={eraser}
          onUndo={() => {
            dispatch({ type: 'undo' });
          }}
          onToggleEraser={() => {
            setEraser((e) => !e);
          }}
          onClear={() => {
            dispatch({ type: 'clear' });
            setEraser(false);
          }}
        />
        <Button
          variant={actionVariant}
          className="dictation-action"
          data-testid={actionTestId}
          onClick={() => {
            setEraser(false);
            onAction(ink.strokes);
          }}
        >
          {actionLabel}
        </Button>
      </div>
    </>
  );
}

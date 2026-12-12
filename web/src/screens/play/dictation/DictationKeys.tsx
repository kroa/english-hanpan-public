import { motion, useReducedMotion } from 'framer-motion';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Button } from '../../../components/Button';
import { Icon } from '../../../components/Icon';
import { LetterKeyboard, type KeyboardLayout } from '../../../components/LetterKeyboard';
import { NotebookPaper } from '../../../components/notebook/NotebookPaper';
import { useElementSize } from '../../../components/notebook/useElementSize';
import type { DictationSentence } from '../../../data/dictationSchema';
import { RULES, lineTop, notebookHeightFor, type NotebookLayout } from '../../../lib/ink/guide';
import { placeTyped } from '../../../lib/ink/typed';
import { INK_WIDTH } from '../../../lib/ink/types';
import { KEYS_TEXT } from './dictationText';

let measureCtx: CanvasRenderingContext2D | null | undefined;

/** Width of `text` in the display font at `size` (any unit), or undefined where text cannot be measured. */
function textWidth(text: string, size: number): number | undefined {
  if (measureCtx === undefined) {
    try {
      measureCtx = document.createElement('canvas').getContext('2d');
    } catch {
      measureCtx = null;
    }
  }
  if (!measureCtx || typeof measureCtx.measureText !== 'function') return undefined;
  const family = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif';
  measureCtx.font = `800 ${String(size)}px ${family}`;
  const width = measureCtx.measureText(text).width;
  return width > 0 ? width : undefined;
}

/** Letter size on the typed line, as a share of one set (a bit bigger than the printed answer: it is the child's own line). */
const FONT = 0.36;

interface DictationKeysProps {
  readonly layout: NotebookLayout;
  /** Sets drawn: enough for the whole answer, so the paper does not grow while typing. */
  readonly lines: number;
  /** One entry per word ('' = not typed yet). */
  readonly slots: readonly string[];
  readonly cursor: number;
  /** Printed after the last word (grades 3~5 do not type the end mark). */
  readonly tail: string;
  readonly wrong: readonly number[];
  readonly wrongKey: number;
  readonly hinted: readonly boolean[];
  /** The sentence is over (right or shown): no caret, the keyboard rests. */
  readonly finished: boolean;
  readonly top: ReactNode;
  /** After the sentence: the picture and meaning (null while typing). */
  readonly reveal: { readonly sentence: DictationSentence; readonly picture: boolean } | null;
  readonly keyboard: KeyboardLayout;
  /** Grade 6: Shift and the marks. */
  readonly marks: boolean;
  readonly caps: boolean;
  readonly pulse: readonly string[];
  readonly pulseKey: number;
  readonly hintsLeft: number;
  /** The "다음" button after the answer was shown. */
  readonly showNext: boolean;
  readonly onLetter: (letter: string) => void;
  readonly onErase: () => void;
  readonly onShift: () => void;
  readonly onHint: () => void;
  readonly onCheck: () => void;
  readonly onNext: () => void;
}

/**
 * The keyboard alternative of sentence dictation (ADR 0018 9절, dictation-game.md 4-3절, sentence-dictation.md 5절): the same
 * notebook sheet, the typed words on its lines, then the hint and check buttons and the drawn keyboard. Props only; the round
 * (lib/game/dictation.ts) checks the sentence. Nothing typed is stored.
 */
export function DictationKeys({
  layout,
  lines,
  slots,
  cursor,
  tail,
  wrong,
  wrongKey,
  hinted,
  finished,
  top,
  reveal,
  keyboard,
  marks,
  caps,
  pulse,
  pulseKey,
  hintsLeft,
  showNext,
  onLetter,
  onErase,
  onShift,
  onHint,
  onCheck,
  onNext,
}: DictationKeysProps) {
  const reduceMotion = useReducedMotion() ?? false;
  const areaRef = useRef<HTMLDivElement>(null);
  const area = useElementSize(areaRef);
  const H = layout.lineHeight;
  // The drawn width of each typed word (view units, the same as px of a font that size), so the gaps are all equal. Measured
  // again once the web font has loaded; without a 2D context (old browsers, tests) the letter estimate is used.
  const [, setFontsReady] = useState(0);
  useEffect(() => {
    let live = true;
    if (!('fonts' in document)) return undefined;
    void document.fonts.ready.then(() => {
      if (live) setFontsReady((n) => n + 1);
    });
    return () => {
      live = false;
    };
  }, []);
  const measured = slots.map((w) => (w === '' ? undefined : textWidth(w, H * FONT)));
  const placed = placeTyped(layout, slots, tail, INK_WIDTH, measured);
  const lastSlot = placed.slots.at(-1);
  const shownLines = Math.max(lines, placed.lines);
  const viewHeight = notebookHeightFor(layout, shownLines);
  const ratio = INK_WIDTH / viewHeight;
  const frame =
    area && area.width > 0 && area.height > 0
      ? (() => {
          const width = Math.min(area.width, area.height * ratio);
          return { width, height: width / ratio };
        })()
      : null;
  // ~7px left and right on screen, in view units.
  const shake = frame ? (7 * INK_WIDTH) / frame.width : 20;
  const caretSlot = finished ? undefined : (placed.slots[Math.min(cursor, placed.slots.length - 1)] ?? undefined);
  const caretX = caretSlot ? (cursor >= slots.length ? caretSlot.x1 : (slots[cursor] ?? '') === '' ? caretSlot.x0 : caretSlot.x1) : 0;
  const typed = slots.filter((s) => s !== '').join(' ');
  const empty = slots.every((s) => s === '');

  return (
    <>
      <div className="dictation-sheet dictation-sheet--keys" data-testid="dictation-sheet">
        <span className="dictation-holes" aria-hidden="true">
          {Array.from({ length: 6 }, (_, i) => (
            <i key={i} />
          ))}
        </span>
        {top}
        <div ref={areaRef} className="dictation-area dictation-area--keys" data-testid="notebook-area">
          <div
            className="notebook-frame"
            data-testid="notebook"
            data-mode="keyboard"
            data-size={layout.size}
            data-lines={shownLines}
            style={frame ? { width: frame.width, height: frame.height } : { width: '100%', aspectRatio: `${String(INK_WIDTH)} / ${String(viewHeight)}` }}
          >
            <NotebookPaper layout={layout} lines={shownLines} viewWidth={INK_WIDTH} />
            <svg className="notebook-typed" viewBox={`0 0 ${String(INK_WIDTH)} ${String(viewHeight)}`} preserveAspectRatio="xMinYMin meet" aria-hidden="true">
              {placed.slots.map((s) => {
                const base = lineTop(layout, s.line) + H * RULES.base;
                const isWrong = wrong.includes(s.word);
                return (
                  <motion.g
                    key={`${String(s.word)}-${isWrong ? String(wrongKey) : 'ok'}`}
                    data-testid="typed-word"
                    data-word={s.word}
                    data-state={isWrong ? 'wrong' : hinted[s.word] ? 'hint' : s.empty ? 'empty' : 'typed'}
                    initial={false}
                    animate={isWrong ? { x: reduceMotion ? [0, -4, 0] : [0, -shake, shake, -shake, shake, 0] } : { x: 0 }}
                    transition={{ duration: reduceMotion ? 0.2 : 0.5, ease: 'easeInOut' }}
                  >
                    {isWrong ? (
                      <rect className="notebook-typed-wrong" x={s.x0 - H * 0.04} y={base - H * 0.5} width={s.x1 - s.x0 + H * 0.08} height={H * 0.66} rx={H * 0.12} />
                    ) : null}
                    {s.empty ? <line className="notebook-typed-blank" x1={s.x0} x2={s.x1} y1={base + H * 0.06} y2={base + H * 0.06} /> : null}
                    {hinted[s.word] ? <line className="notebook-typed-hint" x1={s.x0} x2={s.x1} y1={base + H * 0.08} y2={base + H * 0.08} /> : null}
                  </motion.g>
                );
              })}
              {/* One text per word (natural letter spacing), placed by its measured width: equal gaps between words. */}
              <g>
                {placed.slots.map((sl) => {
                  const word = slots[sl.word] ?? '';
                  if (word === '') return null;
                  return (
                    <text key={sl.word} className="notebook-letter" data-word={sl.word} x={sl.x0} y={lineTop(layout, sl.line) + H * RULES.base} fontSize={H * FONT}>
                      {word}
                    </text>
                  );
                })}
              </g>
              {tail && lastSlot ? (
                <text
                  className="notebook-letter notebook-letter--tail"
                  x={lastSlot.x1 + layout.letter * 0.1}
                  y={lineTop(layout, lastSlot.line) + H * RULES.base}
                  fontSize={H * FONT}
                >
                  {tail}
                </text>
              ) : null}
              {caretSlot ? (
                <rect
                  className="notebook-caret"
                  data-testid="typed-caret"
                  x={caretX + H * 0.02}
                  y={lineTop(layout, caretSlot.line) + H * RULES.top}
                  width={H * 0.035}
                  height={H * (RULES.bottom - RULES.top)}
                  rx={H * 0.02}
                />
              ) : null}
            </svg>
          </div>
        </div>
        <p className="sr-only" data-testid="typed-text">
          {typed === '' ? '아직 쓴 글자가 없어요' : `내가 쓴 문장: ${typed}${tail}`}
        </p>
        {reveal ? (
          <motion.p
            className="dictation-meaning"
            data-testid="dictation-meaning"
            initial={reduceMotion ? false : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
          >
            {reveal.picture ? (
              <span className="dictation-meaning-emoji" role="img" aria-label="그림" data-testid="dictation-emoji">
                {reveal.sentence.emoji}
              </span>
            ) : null}
            <span className="sr-only">{`정답: ${reveal.sentence.words.join(' ')}${reveal.sentence.end}`}</span>
          </motion.p>
        ) : null}
      </div>

      <div className="dictation-keys-row">
        {showNext ? (
          <Button className="dictation-action" data-testid="keys-next" onClick={onNext}>
            {KEYS_TEXT.next}
          </Button>
        ) : (
          <>
            <Button
              variant="secondary"
              className="dictation-pill dictation-keys-hint"
              data-testid="hint-button"
              disabled={finished || hintsLeft === 0}
              onClick={onHint}
            >
              <Icon name="bulb" />
              {KEYS_TEXT.hint}
              <span className="dictation-keys-count" aria-hidden="true">
                {hintsLeft}
              </span>
              <span className="sr-only">{`, ${String(hintsLeft)}번 남음`}</span>
            </Button>
            <Button className="dictation-action" data-testid="check-button" disabled={finished || empty} onClick={onCheck}>
              <Icon name="check" size={28} />
              {KEYS_TEXT.check}
            </Button>
          </>
        )}
      </div>
      <div className="dictation-keys-board">
        <LetterKeyboard
          layout={keyboard}
          space
          marks={marks}
          caps={caps}
          pulse={pulse}
          pulseKey={pulseKey}
          disabled={finished}
          onLetter={onLetter}
          onErase={onErase}
          onShift={onShift}
        />
      </div>
    </>
  );
}

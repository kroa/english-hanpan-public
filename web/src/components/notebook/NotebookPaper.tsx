import { RULES, lineTop, notebookHeightFor, type NotebookLayout, type PlacedLetter } from '../../lib/ink/guide';
import './Notebook.css';

/** Answer letters on the paper: printed (comparison), dotted outline (copy, grades 1~4), faint (copy 5~6), behind the ink (겹쳐 보기). */
export type AnswerStyle = 'print' | 'dash' | 'faint' | 'overlay';

export interface PaperAnswer {
  readonly letters: readonly PlacedLetter[];
  readonly style: AnswerStyle;
  /** Grade 6: the capital and the end mark get a blush box (dictation-game.md 6-1). */
  readonly emphasize?: boolean;
}

interface NotebookPaperProps {
  readonly layout: NotebookLayout;
  /** Sets to draw (the comparison can show more or fewer than the writing notebook). */
  readonly lines: number;
  /** Width of the view in virtual units: INK_WIDTH for writing, INK_WIDTH / 0.74 for the smaller comparison. */
  readonly viewWidth: number;
  /** Boxes, dots and faint first letters (writing and copying only). */
  readonly showGuide?: boolean;
  /** The faint first letters with the boxes (off in the copy step, where the whole answer is dotted). */
  readonly hints?: boolean;
  /** "끊어 듣기": the box of the word being read lights up. */
  readonly glow?: { readonly index: number; readonly key: number } | null;
  readonly answer?: PaperAnswer | null;
}

/** Text size of one letter, from the mockup (`s * 12.5` with s = H x 0.0262). */
const FONT = 0.3275;

/**
 * The paper behind the writing (ADR 0018 1절, sentence-dictation-v2.md 2절·9절): 4-line sets, the writing help and, after
 * "다 썼어요", the answer. An SVG layer under the canvas; it never holds the child's writing. Decorative for screen readers:
 * the canvas has the name and the screen reads the answer out as text.
 */
export function NotebookPaper({ layout, lines, viewWidth, showGuide = false, hints = true, glow = null, answer = null }: NotebookPaperProps) {
  const H = layout.lineHeight;
  const height = notebookHeightFor(layout, lines);
  const sets = Array.from({ length: Math.max(1, lines) }, (_, i) => lineTop(layout, i));
  const guide = showGuide ? layout.guide : null;
  return (
    <svg
      className="notebook-paper"
      viewBox={`0 0 ${String(viewWidth)} ${String(height)}`}
      preserveAspectRatio="xMinYMin meet"
      aria-hidden="true"
      data-testid="notebook-paper"
      data-lines={lines}
    >
      {sets.map((top, i) => (
        <g key={i} className="notebook-set">
          <line className="notebook-rule" x1={0} x2={viewWidth} y1={top + H * RULES.top} y2={top + H * RULES.top} />
          <line className="notebook-rule notebook-rule--mid" x1={0} x2={viewWidth} y1={top + H * RULES.mid} y2={top + H * RULES.mid} />
          <line className="notebook-rule notebook-rule--base" x1={0} x2={viewWidth} y1={top + H * RULES.base} y2={top + H * RULES.base} />
          <line className="notebook-rule" x1={0} x2={viewWidth} y1={top + H * RULES.bottom} y2={top + H * RULES.bottom} />
        </g>
      ))}

      {guide?.kind === 'boxes'
        ? layout.spans.map((span, i) => {
            const top = lineTop(layout, span.line);
            const hint = hints ? (guide.hints[i] ?? null) : null;
            const lit = glow?.index === i;
            return (
              <g key={i} className="notebook-box" data-testid="notebook-box" data-glow={lit ? 'true' : undefined}>
                {lit ? (
                  <rect
                    key={glow.key}
                    className="notebook-box-glow"
                    x={span.x0}
                    y={top + H * 0.06}
                    width={span.x1 - span.x0}
                    height={H * 0.88}
                    rx={H * 0.16}
                  />
                ) : null}
                <rect className="notebook-box-line" x={span.x0} y={top + H * 0.06} width={span.x1 - span.x0} height={H * 0.88} rx={H * 0.16} />
                {hint ? (
                  <text
                    className="notebook-hint"
                    data-testid="notebook-hint"
                    x={span.x0 + H * 0.09 + layout.letter / 2}
                    y={top + H * RULES.base}
                    fontSize={H * FONT}
                    textAnchor="middle"
                  >
                    {hint}
                  </text>
                ) : null}
              </g>
            );
          })
        : null}
      {guide?.kind === 'dots'
        ? layout.spans.map((span, i) => {
            const cy = lineTop(layout, span.line) + H * RULES.base;
            const lit = glow?.index === i;
            return (
              <g key={i} data-glow={lit ? 'true' : undefined}>
                {lit ? <circle key={glow.key} className="notebook-dot-glow" cx={span.x0} cy={cy} r={H * 0.09} /> : null}
                <circle className="notebook-dot" data-testid="notebook-dot" cx={span.x0} cy={cy} r={H * 0.045} />
              </g>
            );
          })
        : null}

      {answer ? (
        <g className={`notebook-answer notebook-answer--${answer.style}`} data-testid="notebook-answer" data-style={answer.style}>
          {answer.letters.map((c, i) => {
            const base = lineTop(layout, c.line) + H * RULES.base;
            const size = H * FONT * Math.min(1, c.cell / layout.letter);
            const emph = answer.emphasize === true && c.edge;
            return (
              <g key={i}>
                {emph ? (
                  <rect
                    className="notebook-emph"
                    data-testid="notebook-emph"
                    x={c.x}
                    y={base - H * 0.46}
                    width={c.cell}
                    height={H * 0.62}
                    rx={H * 0.1}
                  />
                ) : null}
                <text className={emph ? 'notebook-letter notebook-letter--emph' : 'notebook-letter'} x={c.x + c.cell / 2} y={base} fontSize={size} textAnchor="middle">
                  {c.ch}
                </text>
              </g>
            );
          })}
        </g>
      ) : null}
    </svg>
  );
}

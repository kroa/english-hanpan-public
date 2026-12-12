// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notebookLayout, placeAnswer } from '../../lib/ink/guide';
import { INK_WIDTH, type InkPoint, type Stroke } from '../../lib/ink/types';
import type { SoundKind } from '../../lib/sound';
import { FakeSound } from '../../test/FakeSound';
import { InkView } from './InkView';
import { NotebookCanvas } from './NotebookCanvas';
import { NotebookPaper } from './NotebookPaper';
import { NotebookTools } from './NotebookTools';

/** A recording 2D context: drawing calls only (nothing can read pixels back). */
function fakeContext() {
  const calls: string[] = [];
  const ctx = {
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    strokeStyle: '',
    fillStyle: '',
    clearRect: () => calls.push('clear'),
    beginPath: () => calls.push('begin'),
    moveTo: () => calls.push('move'),
    lineTo: () => calls.push('line'),
    quadraticCurveTo: () => calls.push('quad'),
    arc: () => calls.push('arc'),
    stroke: () => calls.push('stroke'),
    fill: () => calls.push('fill'),
  };
  return { ctx, calls };
}

let fake = fakeContext();
const RECT = { left: 0, top: 0, width: 500, height: 300, right: 500, bottom: 300, x: 0, y: 0, toJSON: () => ({}) };

beforeEach(() => {
  fake = fakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => fake.ctx as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'getBoundingClientRect').mockImplementation(() => RECT);
});
afterEach(cleanup);

const sentence = (words: string[], end: '.' | '?' | '!' = '.', spell?: number) => ({ words, end, ...(spell === undefined ? {} : { spell: { index: spell } }) });

describe('NotebookPaper (sentence-dictation-v2.md 2절·3-2절)', () => {
  it('draws 4 rules per set and grade 1 boxes with every faint first letter, nothing else', () => {
    const layout = notebookLayout(1, sentence(['I', 'like', 'cats'], '.', 2), 'compact');
    const { container } = render(<NotebookPaper layout={layout} lines={layout.lines} viewWidth={INK_WIDTH} showGuide />);
    expect(container.querySelectorAll('.notebook-rule')).toHaveLength(4 * layout.lines);
    expect(container.querySelectorAll('.notebook-rule--base')).toHaveLength(layout.lines);
    expect(screen.getAllByTestId('notebook-box')).toHaveLength(3);
    expect(screen.getAllByTestId('notebook-hint').map((h) => h.textContent)).toEqual(['I', 'l', 'c']);
    expect(container.textContent).toBe('Ilc');
    expect(screen.getByTestId('notebook-paper').getAttribute('aria-hidden')).toBe('true');
  });

  it('grades 2~3: one faint letter on the spell box; grade 4: boxes only; grade 5: dots; grade 6: nothing', () => {
    const g2 = notebookLayout(2, sentence(['I', 'have', 'a', 'ball'], '.', 3), 'compact');
    const { container, rerender } = render(<NotebookPaper layout={g2} lines={g2.lines} viewWidth={INK_WIDTH} showGuide />);
    expect(container.textContent).toBe('b');
    const g3 = notebookLayout(3, sentence(['The', 'dog', 'is', 'big'], '.', 3), 'compact');
    rerender(<NotebookPaper layout={g3} lines={g3.lines} viewWidth={INK_WIDTH} showGuide />);
    expect(screen.getAllByTestId('notebook-box')).toHaveLength(4);
    expect(container.textContent).toBe('b');
    const g4 = notebookLayout(4, sentence(['The', 'dog', 'is', 'very', 'big'], '.', 4), 'compact');
    rerender(<NotebookPaper layout={g4} lines={g4.lines} viewWidth={INK_WIDTH} showGuide />);
    expect(screen.getAllByTestId('notebook-box')).toHaveLength(5);
    expect(screen.queryAllByTestId('notebook-dot')).toHaveLength(0);
    expect(container.textContent).toBe('');
    const g5 = notebookLayout(5, sentence(['She', 'goes', 'to', 'school']), 'compact');
    rerender(<NotebookPaper layout={g5} lines={g5.lines} viewWidth={INK_WIDTH} showGuide glow={{ index: 2, key: 1 }} />);
    expect(screen.getAllByTestId('notebook-dot')).toHaveLength(4);
    expect(container.querySelectorAll('[data-glow="true"]')).toHaveLength(1);
    expect(screen.queryAllByTestId('notebook-box')).toHaveLength(0);
    const g6 = notebookLayout(6, sentence(['Can', 'you', 'help', 'me,', 'please'], '?'), 'compact');
    rerender(<NotebookPaper layout={g6} lines={g6.lines} viewWidth={INK_WIDTH} showGuide />);
    expect(screen.queryAllByTestId('notebook-dot')).toHaveLength(0);
    expect(screen.queryAllByTestId('notebook-box')).toHaveLength(0);
    expect(container.querySelectorAll('.notebook-rule')).toHaveLength(12);
  });

  it('the copy step can hide the faint letters; the chunk glow lights one box', () => {
    const layout = notebookLayout(1, sentence(['I', 'like', 'cats']), 'compact');
    const { container } = render(<NotebookPaper layout={layout} lines={layout.lines} viewWidth={INK_WIDTH} showGuide hints={false} glow={{ index: 1, key: 3 }} />);
    expect(container.textContent).toBe('');
    expect(screen.getAllByTestId('notebook-box').map((b) => b.getAttribute('data-glow'))).toEqual([null, 'true', null]);
  });

  it('the answer shows only when passed; grade 6 highlights the capital and the end mark', () => {
    const s = sentence(['Can', 'you', 'help', 'me,', 'please'], '?');
    const layout = notebookLayout(6, s, 'compact');
    const { letters, lines } = placeAnswer(layout, s);
    const { container, rerender } = render(<NotebookPaper layout={layout} lines={lines} viewWidth={INK_WIDTH} />);
    expect(screen.queryByTestId('notebook-answer')).toBeNull();
    rerender(<NotebookPaper layout={layout} lines={lines} viewWidth={INK_WIDTH} answer={{ letters, style: 'print', emphasize: true }} />);
    expect(container.textContent).toBe('Canyouhelpme,please?');
    expect(screen.getAllByTestId('notebook-emph')).toHaveLength(2);
    rerender(<NotebookPaper layout={layout} lines={lines} viewWidth={INK_WIDTH} answer={{ letters, style: 'dash' }} />);
    expect(screen.getByTestId('notebook-answer').getAttribute('data-style')).toBe('dash');
    expect(screen.queryAllByTestId('notebook-emph')).toHaveLength(0);
  });
});

describe('NotebookCanvas (ADR 0018 2·3절)', () => {
  function setup(strokes: readonly Stroke[] = [], eraser = false) {
    const onStroke = vi.fn<(p: InkPoint[]) => void>();
    const onErase = vi.fn<(ids: number[]) => void>();
    const utils = render(<NotebookCanvas viewWidth={1000} viewHeight={600} strokes={strokes} eraser={eraser} onStroke={onStroke} onErase={onErase} />);
    return { ...utils, onStroke, onErase, canvas: screen.getByTestId('notebook-canvas') };
  }

  it('has a name and the stroke count, and maps a drag to virtual points (500px wide = 1000 units)', () => {
    const { canvas, onStroke } = setup([{ id: 1, points: [{ x: 1, y: 1 }] }]);
    expect(canvas.getAttribute('role')).toBe('img');
    expect(canvas.getAttribute('aria-label')).toContain('공책');
    expect(canvas.getAttribute('data-stroke-count')).toBe('1');
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 60, clientY: 20 });
    fireEvent.pointerMove(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 110, clientY: 70 });
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 110, clientY: 70 });
    expect(onStroke).toHaveBeenCalledTimes(1);
    expect(onStroke.mock.calls[0]?.[0]).toEqual([
      { x: 20, y: 40 },
      { x: 120, y: 40 },
      { x: 220, y: 140 },
    ]);
    expect(fake.calls).toContain('line');
  });

  it('points outside the canvas are clamped to the notebook', () => {
    const { canvas, onStroke } = setup();
    fireEvent.pointerDown(canvas, { pointerId: 2, pointerType: 'touch', clientX: -50, clientY: 10 });
    fireEvent.pointerUp(canvas, { pointerId: 2, pointerType: 'touch', clientX: 900, clientY: 900 });
    expect(onStroke.mock.calls[0]?.[0]).toEqual([{ x: 0, y: 20 }]);
  });

  it('a second finger during a stroke and a touch after a pen are ignored (palm)', () => {
    const { canvas, onStroke } = setup();
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerDown(canvas, { pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 10 });
    fireEvent.pointerUp(canvas, { pointerId: 2, pointerType: 'touch', clientX: 200, clientY: 10 });
    expect(onStroke).not.toHaveBeenCalled();
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
    expect(onStroke).toHaveBeenCalledTimes(1);
    fireEvent.pointerDown(canvas, { pointerId: 3, pointerType: 'pen', clientX: 30, clientY: 30 });
    fireEvent.pointerUp(canvas, { pointerId: 3, pointerType: 'pen', clientX: 30, clientY: 30 });
    expect(onStroke).toHaveBeenCalledTimes(2);
    fireEvent.pointerDown(canvas, { pointerId: 4, pointerType: 'touch', clientX: 50, clientY: 50 });
    fireEvent.pointerUp(canvas, { pointerId: 4, pointerType: 'touch', clientX: 50, clientY: 50 });
    expect(onStroke).toHaveBeenCalledTimes(2);
  });

  it('a pen landing during a palm stroke replaces it', () => {
    const { canvas, onStroke } = setup();
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerDown(canvas, { pointerId: 5, pointerType: 'pen', clientX: 100, clientY: 100 });
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
    fireEvent.pointerUp(canvas, { pointerId: 5, pointerType: 'pen', clientX: 100, clientY: 100 });
    expect(onStroke).toHaveBeenCalledTimes(1);
    expect(onStroke.mock.calls[0]?.[0]).toEqual([{ x: 200, y: 200 }]);
  });

  it('the eraser removes touched strokes and never draws', () => {
    const strokes: Stroke[] = [
      { id: 7, points: [{ x: 100, y: 100 }, { x: 300, y: 100 }] },
      { id: 8, points: [{ x: 800, y: 500 }] },
    ];
    const { canvas, onStroke, onErase } = setup(strokes, true);
    expect(canvas.getAttribute('data-eraser')).toBe('on');
    fireEvent.pointerDown(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 52 });
    fireEvent.pointerUp(canvas, { pointerId: 1, pointerType: 'mouse', clientX: 100, clientY: 52 });
    expect(onErase).toHaveBeenCalledWith([7]);
    expect(onStroke).not.toHaveBeenCalled();
  });

  it('long press menus are blocked on the canvas', () => {
    const { canvas } = setup();
    const event = new MouseEvent('contextmenu', { bubbles: true, cancelable: true });
    canvas.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

describe('InkView', () => {
  it('is a locked picture of the same strokes (no pointer drawing)', () => {
    const strokes: Stroke[] = [{ id: 1, points: [{ x: 1, y: 1 }, { x: 5, y: 5 }] }];
    render(<InkView strokes={strokes} viewWidth={INK_WIDTH / 0.74} />);
    const view = screen.getByTestId('ink-view');
    expect(view.getAttribute('data-stroke-count')).toBe('1');
    expect(view.getAttribute('aria-label')).toBe('내가 쓴 글씨');
    const before = fake.calls.length;
    fireEvent.pointerDown(view, { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 });
    fireEvent.pointerUp(view, { pointerId: 1, pointerType: 'mouse', clientX: 10, clientY: 10 });
    expect(fake.calls.length).toBe(before);
  });
});

describe('NotebookTools', () => {
  it('three named tools; the eraser is a toggle; disabled tools do nothing', () => {
    const onUndo = vi.fn();
    const onToggleEraser = vi.fn();
    const onClear = vi.fn();
    const play = vi.fn<(k: SoundKind) => void>();
    const tools = (on: boolean) => (
      <FakeSound play={play} unlock={vi.fn()} initialMuted={false}>
        <NotebookTools canUndo={on} canClear={on} eraser={on} onUndo={onUndo} onToggleEraser={onToggleEraser} onClear={onClear} />
      </FakeSound>
    );
    const { rerender } = render(tools(false));
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual(['되돌리기', '지우개', '전체 지움']);
    fireEvent.click(screen.getByTestId('tool-undo'));
    fireEvent.click(screen.getByTestId('tool-clear'));
    expect(onUndo).not.toHaveBeenCalled();
    expect(onClear).not.toHaveBeenCalled();
    expect(screen.getByTestId('tool-eraser').getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(screen.getByTestId('tool-eraser'));
    expect(onToggleEraser).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('tap');
    rerender(tools(true));
    expect(screen.getByTestId('tool-eraser').getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByTestId('tool-undo'));
    fireEvent.click(screen.getByTestId('tool-clear'));
    expect(onUndo).toHaveBeenCalledTimes(1);
    expect(onClear).toHaveBeenCalledTimes(1);
  });
});

import { useCallback, useEffect, useLayoutEffect, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { INK_LINE_PX, canvasPixelRatio, drawStrokes } from '../../lib/ink/draw';
import { hitTest, thinPoints } from '../../lib/ink/ink';
import { acceptPointer, type InkPointerType } from '../../lib/ink/pointer';
import type { InkPoint, Stroke } from '../../lib/ink/types';
import { useElementSize } from './useElementSize';

/** Points closer than this (virtual units) are merged when a stroke ends. */
const MIN_POINT_GAP = 1.5;
/** The eraser touches strokes this far from the finger, in CSS px. */
const ERASER_RADIUS_PX = 14;

interface NotebookCanvasProps {
  /** Virtual size of the notebook (width INK_WIDTH). The canvas keeps this ratio; its CSS box decides the scale. */
  readonly viewWidth: number;
  readonly viewHeight: number;
  readonly strokes: readonly Stroke[];
  /** Eraser on: touching a stroke removes it instead of drawing. */
  readonly eraser: boolean;
  readonly onStroke: (points: InkPoint[]) => void;
  readonly onErase: (ids: number[]) => void;
}

interface Active {
  readonly pointerId: number;
  readonly type: InkPointerType;
  readonly points: InkPoint[];
}

type Ctx = CanvasRenderingContext2D;

/**
 * The writing canvas (ADR 0018 1·2·3절): the only place with pointer events and a drawing context. Strokes come in as props
 * (the screen's reducer owns them) and are redrawn from virtual points at every size, so a rotation keeps the writing.
 * The stroke being drawn is drawn straight away segment by segment (no React render per move). Nothing here reads pixels,
 * exports an image or keeps a stroke anywhere but memory.
 */
export function NotebookCanvas({ viewWidth, viewHeight, strokes, eraser, onStroke, onErase }: NotebookCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(canvasRef);
  const activeRef = useRef<Active | null>(null);
  const penSeenRef = useRef(false);
  // Latest props for the pointer handlers and redraws (updated after render, never during it).
  const strokesRef = useRef(strokes);
  const eraserRef = useRef(eraser);
  useLayoutEffect(() => {
    strokesRef.current = strokes;
    eraserRef.current = eraser;
  }, [strokes, eraser]);
  const geometry = useRef({ scale: 1, ratio: 1, color: '' });

  const context = (): Ctx | null => canvasRef.current?.getContext('2d') ?? null;

  const redraw = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d') ?? null;
    if (!canvas || !ctx) return;
    const { scale, ratio, color } = geometry.current;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(ctx, strokesRef.current, scale, color, ratio);
    const active = activeRef.current;
    if (active && !eraserRef.current) drawStrokes(ctx, [{ id: -1, points: active.points }], scale, color, ratio);
  }, []);

  // Backing store: CSS size x pixel ratio (capped), then a full redraw.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.width <= 0) return;
    const ratio = canvasPixelRatio(size.width, size.height, window.devicePixelRatio);
    canvas.width = Math.max(1, Math.round(size.width * ratio));
    canvas.height = Math.max(1, Math.round(size.height * ratio));
    geometry.current = { scale: (size.width / viewWidth) * ratio, ratio, color: getComputedStyle(canvas).color };
    redraw();
  }, [size, viewWidth, redraw]);

  useEffect(() => {
    redraw();
  }, [strokes, redraw]);

  const toPoint = (e: { clientX: number; clientY: number }): InkPoint | null => {
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return null;
    const x = ((e.clientX - rect.left) / rect.width) * viewWidth;
    const y = ((e.clientY - rect.top) / rect.height) * viewHeight;
    return { x: Math.min(viewWidth, Math.max(0, x)), y: Math.min(viewHeight, Math.max(0, y)) };
  };

  const eraseAt = (p: InkPoint) => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const radius = rect && rect.width > 0 ? (ERASER_RADIUS_PX * viewWidth) / rect.width : ERASER_RADIUS_PX;
    const ids = hitTest(strokesRef.current, p, radius);
    if (ids.length > 0) onErase(ids);
  };

  const segment = (a: InkPoint, b: InkPoint) => {
    const ctx = context();
    if (!ctx) return;
    const { scale, ratio, color } = geometry.current;
    ctx.lineWidth = INK_LINE_PX * ratio;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(a.x * scale, a.y * scale);
    ctx.lineTo(b.x * scale, b.y * scale);
    ctx.stroke();
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const type = e.pointerType;
    const decision = acceptPointer(type, penSeenRef.current, activeRef.current?.type ?? null);
    if (decision === 'ignore') return;
    if (type === 'pen') penSeenRef.current = true;
    const p = toPoint(e);
    if (!p) return;
    e.preventDefault();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // A synthetic or already-released pointer: drawing still works without capture.
    }
    activeRef.current = { pointerId: e.pointerId, type, points: [p] };
    if (decision === 'replace') redraw(); // the palm's line goes, the pen starts
    if (eraserRef.current) {
      eraseAt(p);
      return;
    }
    segment(p, p);
  };

  const onPointerMove = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = activeRef.current;
    if (active?.pointerId !== e.pointerId) return;
    const events = typeof e.nativeEvent.getCoalescedEvents === 'function' ? e.nativeEvent.getCoalescedEvents() : [];
    const list = events.length > 0 ? events : [e.nativeEvent];
    for (const ev of list) {
      const p = toPoint(ev);
      if (!p) continue;
      if (eraserRef.current) {
        eraseAt(p);
        continue;
      }
      const last = active.points[active.points.length - 1];
      active.points.push(p);
      if (last) segment(last, p);
    }
  };

  const end = (e: ReactPointerEvent<HTMLCanvasElement>) => {
    const active = activeRef.current;
    if (active?.pointerId !== e.pointerId) return;
    activeRef.current = null;
    if (eraserRef.current) return;
    onStroke(thinPoints(active.points, MIN_POINT_GAP));
  };

  return (
    <canvas
      ref={canvasRef}
      className="notebook-canvas"
      role="img"
      aria-label="영어 4선 공책. 손가락이나 펜으로 쓰세요"
      data-testid="notebook-canvas"
      data-stroke-count={strokes.length}
      data-eraser={eraser ? 'on' : 'off'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={end}
      onPointerCancel={end}
      onContextMenu={(e) => {
        e.preventDefault();
      }}
    />
  );
}

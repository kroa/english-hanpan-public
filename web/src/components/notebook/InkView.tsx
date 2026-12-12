import { useEffect, useRef } from 'react';
import { canvasPixelRatio, drawStrokes } from '../../lib/ink/draw';
import type { Stroke } from '../../lib/ink/types';
import { useElementSize } from './useElementSize';

interface InkViewProps {
  readonly strokes: readonly Stroke[];
  /** Virtual width of the view: INK_WIDTH / 0.74 draws the same strokes at 0.74 of the writing size. */
  readonly viewWidth: number;
  readonly label?: string;
}

/**
 * The locked copy of the writing (ADR 0018 8절): the same strokes and the same drawing code, at another scale. No pointer
 * handlers, so nothing can be added after "다 썼어요". Drawing only; never read back.
 */
export function InkView({ strokes, viewWidth, label = '내가 쓴 글씨' }: InkViewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const size = useElementSize(canvasRef);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !size || size.width <= 0) return;
    const ratio = canvasPixelRatio(size.width, size.height, window.devicePixelRatio);
    canvas.width = Math.max(1, Math.round(size.width * ratio));
    canvas.height = Math.max(1, Math.round(size.height * ratio));
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    drawStrokes(ctx, strokes, (size.width / viewWidth) * ratio, getComputedStyle(canvas).color, ratio);
  }, [size, strokes, viewWidth]);

  return <canvas ref={canvasRef} className="notebook-canvas notebook-canvas--locked" role="img" aria-label={label} data-testid="ink-view" data-stroke-count={strokes.length} />;
}

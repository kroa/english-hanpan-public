/**
 * Drawing strokes on a 2D context (ADR 0018 2·3·8절): the writing canvas and the locked comparison view use the same code,
 * so the writing looks the same at any size. Drawing only: nothing here reads pixels or exports an image. Pure apart from
 * the context it is handed (a small interface, so tests pass a recording fake).
 */
import type { InkPoint, Stroke } from './types';

/** The part of CanvasRenderingContext2D this file uses. */
export interface InkContext {
  lineWidth: number;
  lineCap: CanvasLineCap;
  lineJoin: CanvasLineJoin;
  strokeStyle: string | CanvasGradient | CanvasPattern;
  fillStyle: string | CanvasGradient | CanvasPattern;
  beginPath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  quadraticCurveTo(cpx: number, cpy: number, x: number, y: number): void;
  arc(x: number, y: number, radius: number, startAngle: number, endAngle: number): void;
  stroke(): void;
  fill(): void;
}

/** Pencil thickness in CSS px, the same at any notebook size (sentence-dictation-v2.md 2절·9절; round ends). */
export const INK_LINE_PX = 4.5;

/** Backing pixels: devicePixelRatio capped at INK_MAX_DPR, then lowered until the canvas has at most INK_MAX_PIXELS. */
export const INK_MAX_DPR = 2;
export const INK_MAX_PIXELS = 2_000_000;

export function canvasPixelRatio(cssWidth: number, cssHeight: number, devicePixelRatio: number): number {
  const dpr = Math.min(Number.isFinite(devicePixelRatio) && devicePixelRatio > 0 ? devicePixelRatio : 1, INK_MAX_DPR);
  const area = cssWidth * cssHeight;
  if (!(area > 0)) return dpr;
  return Math.min(dpr, Math.sqrt(INK_MAX_PIXELS / area));
}

const scaled = (p: InkPoint, scale: number) => ({ x: p.x * scale, y: p.y * scale });

/** One stroke: a dot for a single point, else midpoint quadratic curves through the points. */
export function drawStroke(ctx: InkContext, points: readonly InkPoint[], scale: number, lineWidth: number = ctx.lineWidth): void {
  const [p0, p1] = points;
  if (!p0) return;
  const a = scaled(p0, scale);
  ctx.beginPath();
  if (!p1) {
    ctx.arc(a.x, a.y, lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.moveTo(a.x, a.y);
  for (let i = 1; i < points.length - 1; i += 1) {
    const p = points[i];
    const q = points[i + 1];
    if (!p || !q) continue;
    const c = scaled(p, scale);
    ctx.quadraticCurveTo(c.x, c.y, ((p.x + q.x) / 2) * scale, ((p.y + q.y) / 2) * scale);
  }
  const last = points[points.length - 1];
  if (last) {
    const z = scaled(last, scale);
    ctx.lineTo(z.x, z.y);
  }
  ctx.stroke();
}

/**
 * Every stroke at `scale` (css width / view width, times the pixel ratio). The line is INK_LINE_PX css px times
 * `pixelRatio` whatever the scale, so a smaller copy (the comparison) keeps the same pencil. The caller clears first.
 */
export function drawStrokes(ctx: InkContext, strokes: readonly Stroke[], scale: number, color: string, pixelRatio = 1): void {
  ctx.lineWidth = INK_LINE_PX * pixelRatio;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  for (const s of strokes) drawStroke(ctx, s.points, scale, ctx.lineWidth);
}

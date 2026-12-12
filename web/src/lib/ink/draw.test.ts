import { describe, expect, it } from 'vitest';
import { INK_LINE_PX, INK_MAX_DPR, INK_MAX_PIXELS, canvasPixelRatio, drawStrokes, type InkContext } from './draw';

function fakeContext() {
  const calls: string[] = [];
  const ctx: InkContext = {
    lineWidth: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    strokeStyle: '',
    fillStyle: '',
    beginPath: () => calls.push('begin'),
    moveTo: (x, y) => calls.push(`move ${String(x)},${String(y)}`),
    lineTo: (x, y) => calls.push(`line ${String(x)},${String(y)}`),
    quadraticCurveTo: (cx, cy, x, y) => calls.push(`quad ${String(cx)},${String(cy)} ${String(x)},${String(y)}`),
    arc: (x, y, r) => calls.push(`arc ${String(x)},${String(y)} r${String(r)}`),
    stroke: () => calls.push('stroke'),
    fill: () => calls.push('fill'),
  };
  return { ctx, calls };
}

describe('drawStrokes', () => {
  it('scales the virtual points, joins them with midpoint curves, and ends on the last point', () => {
    const { ctx, calls } = fakeContext();
    drawStrokes(ctx, [{ id: 1, points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 10 }] }], 0.5, '#1f1b2d');
    expect(calls).toEqual(['begin', 'move 0,0', 'quad 5,0 7.5,2.5', 'line 10,5', 'stroke']);
    expect(ctx.lineWidth).toBe(INK_LINE_PX);
    expect(ctx.lineCap).toBe('round');
    expect(ctx.strokeStyle).toBe('#1f1b2d');
  });

  it('the pencil stays 4.5 css px at any scale (the 0.74 comparison too), times the pixel ratio', () => {
    expect(INK_LINE_PX).toBe(4.5);
    for (const scale of [0.25, 0.74, 1, 3]) {
      const { ctx } = fakeContext();
      drawStrokes(ctx, [{ id: 1, points: [{ x: 0, y: 0 }, { x: 5, y: 5 }] }], scale, 'navy', 2);
      expect(ctx.lineWidth).toBe(9);
    }
  });

  it('a single point is a dot; an empty stroke draws nothing', () => {
    const { ctx, calls } = fakeContext();
    drawStrokes(ctx, [{ id: 1, points: [{ x: 10, y: 10 }] }, { id: 2, points: [] }], 2, 'navy', 2);
    expect(calls).toEqual(['begin', `arc 20,20 r${String(INK_LINE_PX)}`, 'fill']);
  });
});

describe('canvasPixelRatio (ADR 0018 3절)', () => {
  it('caps the device ratio at 2', () => {
    expect(INK_MAX_DPR).toBe(2);
    expect(canvasPixelRatio(390, 200, 3)).toBe(2);
    expect(canvasPixelRatio(390, 200, 1.5)).toBe(1.5);
    expect(canvasPixelRatio(390, 200, Number.NaN)).toBe(1);
    expect(canvasPixelRatio(390, 200, 0)).toBe(1);
  });

  it('lowers the ratio so the canvas stays within 2 megapixels (boundary)', () => {
    // 1000 x 500 css at ratio 2 = exactly 2,000,000 px: allowed
    expect(canvasPixelRatio(1000, 500, 2)).toBe(2);
    const r = canvasPixelRatio(1000, 501, 2);
    expect(r).toBeLessThan(2);
    expect(1000 * 501 * r * r).toBeLessThanOrEqual(INK_MAX_PIXELS + 1e-6);
  });
});

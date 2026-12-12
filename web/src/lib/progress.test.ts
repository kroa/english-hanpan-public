import { describe, expect, it } from 'vitest';
import { progressFraction, stepProgress } from './progress';

describe('progressFraction', () => {
  it('maps the range onto 0..1', () => {
    expect(progressFraction(0)).toBe(0);
    expect(progressFraction(50)).toBe(0.5);
    expect(progressFraction(100)).toBe(1);
    expect(progressFraction(15, 10, 20)).toBe(0.5);
  });

  it('clamps out-of-range and invalid values', () => {
    expect(progressFraction(-10)).toBe(0);
    expect(progressFraction(120)).toBe(1);
    expect(progressFraction(Number.NaN)).toBe(0);
    expect(progressFraction(5, 10, 10)).toBe(0);
    expect(progressFraction(5, 10, 0)).toBe(0);
  });
});

describe('stepProgress', () => {
  it('steps and stops at the bounds', () => {
    expect(stepProgress(20, 20)).toBe(40);
    expect(stepProgress(80, 20)).toBe(100);
    expect(stepProgress(100, 20)).toBe(100);
    expect(stepProgress(10, -20)).toBe(0);
  });
});

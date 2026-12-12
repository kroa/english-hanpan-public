// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import type { ComponentProps } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { boxWaitState } from '../lib/rewardCopy';
import { TreasureBox } from './TreasureBox';

interface MotionRecord {
  animate: { rotate?: number | number[] };
  transition: { duration?: number; repeat?: number };
}

const motionProps: MotionRecord[] = [];
vi.mock('framer-motion', async () => {
  const actual = await vi.importActual<typeof import('framer-motion')>('framer-motion');
  return {
    ...actual,
    useReducedMotion: () => false,
    motion: {
      img: ({ animate, transition, ...rest }: ComponentProps<'img'> & Partial<MotionRecord>) => {
        motionProps.push({
          animate: animate ?? {},
          transition: transition ?? {},
        });
        return <img {...rest} />;
      },
    },
  };
});

afterEach(() => {
  motionProps.length = 0;
  cleanup();
});

describe('waiting box (result-reward.md 3절)', () => {
  it('5~6학년 keeps the waiting box still; the other groups let it sway', () => {
    expect(boxWaitState('5-6')).toBe('still');
    expect(boxWaitState('1-2')).toBe('idle');
    expect(boxWaitState('3-4')).toBe('idle');
  });
  it('renders the state it is given, and the opening shake is its own state', () => {
    const { rerender } = render(<TreasureBox state="still" />);
    expect(screen.getByTestId('treasure-box').getAttribute('data-state')).toBe('still');
    rerender(<TreasureBox state="shaking" />);
    expect(screen.getByTestId('treasure-box').getAttribute('data-state')).toBe('shaking');
  });
  it('disables the waiting sway when state is still (5~6학년), while idle sways', () => {
    render(<TreasureBox state={boxWaitState('5-6')} tilt={7} />);
    expect(motionProps.at(-1)).toEqual({
      animate: { rotate: 7 },
      transition: { duration: 0 },
    });

    render(<TreasureBox state={boxWaitState('3-4')} />);
    const idleCall = motionProps.at(-1);
    expect(Array.isArray(idleCall?.animate.rotate)).toBe(true);
    expect(idleCall?.transition.repeat).toBe(Infinity);
  });
});

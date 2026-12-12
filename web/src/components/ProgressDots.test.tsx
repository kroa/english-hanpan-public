// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { ProgressDots } from './ProgressDots';

afterEach(cleanup);

describe('ProgressDots', () => {
  it('one dot per question with an accessible progress value', () => {
    render(<ProgressDots statuses={['correct', 'revealed', 'current', 'todo', 'todo']} current={2} />);
    const bar = screen.getByRole('progressbar');
    expect(bar.getAttribute('aria-valuemax')).toBe('5');
    expect(bar.getAttribute('aria-valuenow')).toBe('3');
    expect(bar.getAttribute('aria-label')).toBe('문제 5 중 3');
    expect([...bar.children].map((d) => (d as HTMLElement).dataset.status)).toEqual([
      'correct',
      'revealed',
      'current',
      'todo',
      'todo',
    ]);
  });
});

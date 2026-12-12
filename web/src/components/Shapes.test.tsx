// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { Shapes } from './Shapes';

afterEach(cleanup);

describe('Shapes', () => {
  it('is hidden from assistive tech and holds four decorative shapes (CSS shows 4/3/2 by grade)', () => {
    render(<Shapes />);
    const el = screen.getByTestId('shapes');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.querySelectorAll('.shape')).toHaveLength(4);
    expect(el.textContent).toBe('');
  });
});

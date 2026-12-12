// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Link } from './Link';

/** Whether Link left the click to the browser; jsdom cannot follow real navigations, so stop them here. */
let leftToBrowser: boolean | null = null;
const record = (e: MouseEvent) => {
  leftToBrowser = !e.defaultPrevented;
  e.preventDefault();
};

beforeEach(() => {
  leftToBrowser = null;
  window.addEventListener('click', record);
});

afterEach(() => {
  cleanup();
  window.removeEventListener('click', record);
  window.history.replaceState(null, '', '/');
});

describe('Link', () => {
  it('renders a real href and navigates in-app on a plain click', () => {
    render(<Link to={{ name: 'home' }}>홈</Link>);
    const link = screen.getByRole('link', { name: '홈' });
    expect(link.getAttribute('href')).toBe('/home');
    fireEvent.click(link);
    expect(leftToBrowser).toBe(false);
    expect(window.location.pathname).toBe('/home');
  });

  it.each([{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }])(
    'leaves %o clicks to the browser',
    (init) => {
      render(<Link to={{ name: 'home' }}>홈</Link>);
      fireEvent.click(screen.getByRole('link', { name: '홈' }), init);
      expect(leftToBrowser).toBe(true);
      expect(window.location.pathname).toBe('/');
    },
  );

  it('leaves target=_blank links to the browser', () => {
    render(
      <Link to={{ name: 'home' }} target="_blank">
        홈
      </Link>,
    );
    fireEvent.click(screen.getByRole('link', { name: '홈' }));
    expect(leftToBrowser).toBe(true);
    expect(window.location.pathname).toBe('/');
  });
});

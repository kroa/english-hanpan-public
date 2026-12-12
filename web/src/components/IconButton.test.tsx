// @vitest-environment jsdom
import { cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderWithSound } from '../test/sound';
import { IconButton } from './IconButton';

afterEach(cleanup);

describe('IconButton', () => {
  it('is named by aria-label and shows the inline SVG icon', () => {
    renderWithSound(<IconButton icon="back" aria-label="뒤로" />);
    const button = screen.getByRole('button', { name: '뒤로' });
    expect(button.className).toBe('icon-btn icon-btn--rounded');
    const icon = button.querySelector('[data-icon="back"]');
    expect(icon?.getAttribute('aria-hidden')).toBe('true');
    expect(icon?.querySelector('svg')).not.toBeNull();
    expect(button.textContent).toBe('');
  });

  it('circle shape and custom children', () => {
    renderWithSound(
      <IconButton shape="circle" aria-label="음소거">
        <svg data-testid="custom" />
      </IconButton>,
    );
    const button = screen.getByRole('button', { name: '음소거' });
    expect(button.classList.contains('icon-btn--circle')).toBe(true);
    expect(screen.getByTestId('custom')).toBeTruthy();
  });

  it('plays a tap, clicks, and tracks press state', () => {
    const onClick = vi.fn();
    const { play } = renderWithSound(<IconButton icon="home" aria-label="홈" onClick={onClick} />);
    const button = screen.getByRole('button', { name: '홈' });
    fireEvent.pointerDown(button);
    expect(button.getAttribute('data-pressed')).toBe('true');
    fireEvent.pointerUp(button);
    expect(button.getAttribute('data-pressed')).toBeNull();
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('tap');
  });

  it('disabled: no press, no sound, no click', () => {
    const onClick = vi.fn();
    const { play } = renderWithSound(<IconButton icon="lock" aria-label="잠김" disabled onClick={onClick} />);
    const button = screen.getByRole('button', { name: '잠김' });
    fireEvent.pointerDown(button);
    expect(button.getAttribute('data-pressed')).toBeNull();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });
});

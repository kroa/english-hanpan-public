// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { renderWithSound } from '../test/sound';
import { MuteButton } from './MuteButton';

afterEach(cleanup);

describe('MuteButton', () => {
  it('is a 56px circle icon button with a fixed name and aria-pressed state', () => {
    const { play } = renderWithSound(<MuteButton />);
    const button = screen.getByRole('button', { name: '음소거' });
    expect(button.classList.contains('icon-btn')).toBe(true);
    expect(button.classList.contains('icon-btn--circle')).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.querySelector('[data-icon="sound"]')).not.toBeNull();

    act(() => {
      fireEvent.click(button);
    });
    expect(screen.getByRole('button', { name: '음소거' }).getAttribute('aria-pressed')).toBe('true');
    // muting never plays a sound
    expect(play).not.toHaveBeenCalled();
  });

  it('unmuting plays a tap so the child hears sound is back', async () => {
    const { play } = renderWithSound(<MuteButton />, { muted: true });
    const button = screen.getByRole('button', { name: '음소거' });
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(await screen.findByRole('button', { name: '음소거' })).toBeTruthy();
    act(() => {
      fireEvent.click(button);
    });
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(play).toHaveBeenCalledWith('tap');
  });
});

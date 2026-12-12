// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup } from '@testing-library/react';
import { renderWithSound } from '../test/sound';
import { Button } from './Button';

afterEach(cleanup);

describe('Button', () => {
  it('defaults to the primary (mint, edged) variant and plays a tap', () => {
    const onClick = vi.fn();
    const { play } = renderWithSound(<Button onClick={onClick}>시작하기</Button>);
    const button = screen.getByRole('button', { name: '시작하기' });
    expect(button.className).toBe('btn btn--primary');
    expect(button.getAttribute('type')).toBe('button');
    fireEvent.click(button);
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(play).toHaveBeenCalledWith('tap');
  });

  it.each(['secondary', 'coral', 'text'] as const)('renders the flat %s variant', (variant) => {
    renderWithSound(<Button variant={variant}>보조</Button>);
    expect(screen.getByRole('button').classList.contains(`btn--${variant}`)).toBe(true);
    expect(screen.getByRole('button').classList.contains('btn--primary')).toBe(false);
  });

  it('marks pressed on pointer down and releases on up, leave and cancel', () => {
    renderWithSound(<Button>누르기</Button>);
    const button = screen.getByRole('button');
    for (const end of ['pointerUp', 'pointerLeave', 'pointerCancel'] as const) {
      fireEvent.pointerDown(button);
      expect(button.getAttribute('data-pressed')).toBe('true');
      fireEvent[end](button);
      expect(button.getAttribute('data-pressed')).toBeNull();
    }
  });

  it('marks pressed for Space and Enter, not for other keys', () => {
    renderWithSound(<Button>키보드</Button>);
    const button = screen.getByRole('button');
    fireEvent.keyDown(button, { key: 'a' });
    expect(button.getAttribute('data-pressed')).toBeNull();
    for (const key of [' ', 'Enter']) {
      fireEvent.keyDown(button, { key });
      expect(button.getAttribute('data-pressed')).toBe('true');
      fireEvent.keyUp(button, { key });
      expect(button.getAttribute('data-pressed')).toBeNull();
    }
  });

  it('disabled: no press state, no sound, no click', () => {
    const onClick = vi.fn();
    const { play } = renderWithSound(
      <Button disabled onClick={onClick}>
        잠겨 있어요
      </Button>,
    );
    const button = screen.getByRole('button');
    fireEvent.pointerDown(button);
    expect(button.getAttribute('data-pressed')).toBeNull();
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
    expect(play).not.toHaveBeenCalled();
  });

  it('sound={null} stays silent but still clicks', () => {
    const onClick = vi.fn();
    const { play } = renderWithSound(
      <Button sound={null} onClick={onClick}>
        조용히
      </Button>,
    );
    fireEvent.click(screen.getByRole('button'));
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(play).not.toHaveBeenCalled();
  });
});

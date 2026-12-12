import { useState, type HTMLAttributes } from 'react';

type PressHandlers = Pick<
  HTMLAttributes<HTMLElement>,
  'onPointerDown' | 'onPointerUp' | 'onPointerLeave' | 'onPointerCancel' | 'onKeyDown' | 'onKeyUp' | 'onBlur'
>;

/**
 * Tracks the pressed state explicitly (pointer + Space/Enter) so touch devices get the press look too,
 * where :active is unreliable. Returns the handlers and the data-pressed attribute value.
 */
export function usePress(disabled: boolean | undefined): { pressed: boolean; handlers: PressHandlers } {
  const [pressed, setPressed] = useState(false);
  const release = () => {
    setPressed(false);
  };
  return {
    pressed: pressed && !disabled,
    handlers: {
      onPointerDown: () => {
        if (!disabled) setPressed(true);
      },
      onPointerUp: release,
      onPointerLeave: release,
      onPointerCancel: release,
      onKeyDown: (e) => {
        if (!disabled && (e.key === ' ' || e.key === 'Enter')) setPressed(true);
      },
      onKeyUp: release,
      onBlur: release,
    },
  };
}

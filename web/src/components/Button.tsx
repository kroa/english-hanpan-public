import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import type { SoundKind } from '../lib/sound';
import { usePress } from '../hooks/usePress';
import { useSound } from '../sound/soundContext';
import './Button.css';

export type ButtonVariant = 'primary' | 'secondary' | 'coral' | 'text';

export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  /** primary: mint face with a 5px pressable edge (one per screen). secondary/coral/text: flat. */
  variant?: ButtonVariant;
  /** Sound to play on press; null for silence. */
  sound?: SoundKind | null;
  children: ReactNode;
}

/** Pill button. Only the primary variant has the 3D edge; every variant squishes and springs back. */
export function Button({
  variant = 'primary',
  sound = 'tap',
  className,
  onClick,
  disabled,
  children,
  ...rest
}: ButtonProps) {
  const { play } = useSound();
  const { pressed, handlers } = usePress(disabled);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled) {
      return;
    }
    if (sound) {
      play(sound);
    }
    onClick?.(event);
  };

  const classes = ['btn', `btn--${variant}`, className ?? ''].filter(Boolean).join(' ');

  return (
    <button
      {...rest}
      {...handlers}
      type="button"
      className={classes}
      disabled={disabled}
      data-pressed={pressed ? 'true' : undefined}
      onClick={handleClick}
    >
      {children}
    </button>
  );
}

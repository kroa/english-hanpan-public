import type { ButtonHTMLAttributes, MouseEvent, ReactNode } from 'react';
import type { SoundKind } from '../lib/sound';
import { usePress } from '../hooks/usePress';
import { useSound } from '../sound/soundContext';
import { Icon, type IconName } from './Icon';
import './IconButton.css';

type IconSource = { icon: IconName; children?: never } | { icon?: never; children: ReactNode };

export type IconButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-label' | 'children'> &
  IconSource & {
    /** Required: icon-only controls need a spoken name. */
    'aria-label': string;
    /** rounded: 16px corners (default). circle: for the corner mute toggle. */
    shape?: 'rounded' | 'circle';
    iconSize?: 24 | 28;
    sound?: SoundKind | null;
  };

/** 56x56 flat icon button with a hand-drawn SVG icon. Squishes on press and springs back. */
export function IconButton({
  icon,
  children,
  shape = 'rounded',
  iconSize = 24,
  sound = 'tap',
  className,
  onClick,
  disabled,
  ...rest
}: IconButtonProps) {
  const { play } = useSound();
  const { pressed, handlers } = usePress(disabled);

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (disabled) return;
    if (sound) play(sound);
    onClick?.(event);
  };

  const classes = ['icon-btn', `icon-btn--${shape}`, className ?? ''].filter(Boolean).join(' ');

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
      {icon ? <Icon name={icon} size={iconSize} /> : children}
    </button>
  );
}

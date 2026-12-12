import { iconMarkup, type IconName } from '../lib/icons';
import './Icon.css';

export type { IconName };

interface IconProps {
  name: IconName;
  /** Rendered size in px (the drawing stays on its 24px grid). */
  size?: 16 | 20 | 24 | 28 | 32 | 40 | 48;
}

/** Decorative inline SVG icon. The control that holds it carries the accessible name. */
export function Icon({ name, size = 24 }: IconProps) {
  const markup = iconMarkup(name) ?? '';
  return (
    <span
      className={`icon icon--${String(size)}`}
      data-icon={name}
      aria-hidden="true"
      // Trusted: local files from web/src/assets/icons, inlined at build time (no user input).
      dangerouslySetInnerHTML={{ __html: markup }}
    />
  );
}

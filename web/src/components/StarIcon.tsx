import './Star.css';

interface StarIconProps {
  filled: boolean;
  size?: number;
  className?: string;
}

const STAR_PATH =
  'M12 2.6l2.8 5.9 6.4.8-4.7 4.4 1.2 6.4L12 17l-5.7 3.1 1.2-6.4-4.7-4.4 6.4-.8z';

/** Decorative star. Callers provide the accessible text. */
export function StarIcon({ filled, size = 32, className }: StarIconProps) {
  return (
    <svg
      className={`star-icon ${filled ? 'star-icon--filled' : 'star-icon--empty'} ${className ?? ''}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      aria-hidden="true"
      focusable="false"
    >
      <path d={STAR_PATH} />
    </svg>
  );
}

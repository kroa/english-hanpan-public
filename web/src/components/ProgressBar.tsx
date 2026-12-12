import { progressFraction } from '../lib/progress';
import './ProgressBar.css';

interface ProgressBarProps {
  value: number;
  min?: number;
  max?: number;
  label: string;
  /** navy: inside an InfoCard (translucent white track). */
  tone?: 'default' | 'navy';
}

/** Fill moves with transform only: a full-width rounded bar slides in from the left inside a clipped track. */
export function ProgressBar({ value, min = 0, max = 100, label, tone = 'default' }: ProgressBarProps) {
  const fraction = progressFraction(value, min, max);
  return (
    <div
      className={tone === 'navy' ? 'progress progress--navy' : 'progress'}
      role="progressbar"
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
    >
      <div
        className="progress-fill"
        data-testid="progress-fill"
        style={{ transform: `translateX(${((fraction - 1) * 100).toFixed(2)}%)` }}
      />
    </div>
  );
}

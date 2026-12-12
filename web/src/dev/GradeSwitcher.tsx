import { useEffect } from 'react';
import { GRADE_BANDS, type GradeBand } from '../lib/grade';
import { useSound } from '../sound/soundContext';

interface GradeSwitcherProps {
  value: GradeBand;
  onChange: (grade: GradeBand) => void;
}

/** Applies [data-grade] on <html> so tokens.css theme overrides take effect everywhere. */
export function GradeSwitcher({ value, onChange }: GradeSwitcherProps) {
  const { play } = useSound();
  useEffect(() => {
    document.documentElement.dataset.grade = value;
  }, [value]);

  return (
    <div className="grade-switcher" role="group" aria-label="학년 테마">
      {GRADE_BANDS.map((g) => (
        <button
          key={g.id}
          type="button"
          className="grade-chip"
          aria-pressed={g.id === value}
          onClick={() => {
            play('tap');
            onChange(g.id);
          }}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}

import './ProgressDots.css';

export type DotStatus = 'todo' | 'current' | 'correct' | 'revealed';

/** One dot per question. Shape and color both change, so the state is not told by color alone. */
export function ProgressDots({
  statuses,
  current,
  noun = '문제',
}: {
  statuses: readonly DotStatus[];
  current: number;
  /** Spoken name of one step: "문제 5 중 2", "대화 4 중 1". */
  noun?: string;
}) {
  const total = statuses.length;
  const shown = Math.min(total, current + 1);
  return (
    <div
      className="progress-dots"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={total}
      aria-valuenow={shown}
      aria-label={`${noun} ${total} 중 ${shown}`}
      data-testid="progress-dots"
    >
      {statuses.map((status, i) => (
        <span key={i} className={`progress-dot progress-dot--${status}`} data-dot={i} data-status={status} />
      ))}
    </div>
  );
}

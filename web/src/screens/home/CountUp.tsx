import { useEffect, useState } from 'react';

interface CountUpProps {
  from: number;
  to: number;
  reduceMotion: boolean;
  /** Wait before counting (home: 400ms after the screen opens). */
  delayMs?: number;
  durationMs?: number;
  testId?: string;
  className?: string;
}

/** Number that counts from `from` to `to` by text replacement (tabular-nums: no layout shift), then pops. */
export function CountUp({ from, to, reduceMotion, delayMs = 400, durationMs = 600, testId, className }: CountUpProps) {
  const [value, setValue] = useState(reduceMotion ? to : from);
  const [popped, setPopped] = useState(false);

  useEffect(() => {
    if (reduceMotion || from === to) return undefined;
    let frame = 0;
    let start = 0;
    const tick = (t: number) => {
      start ||= t;
      const k = Math.min(1, (t - start) / durationMs);
      setValue(Math.round(from + (to - from) * k));
      if (k < 1) frame = requestAnimationFrame(tick);
      else setPopped(true);
    };
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(tick);
    }, delayMs);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(frame);
    };
  }, [from, to, reduceMotion, delayMs, durationMs]);

  return (
    <span className={`count-up${popped ? ' count-up--pop' : ''} ${className ?? ''}`} data-testid={testId} data-final={to}>
      {reduceMotion || from === to ? to : value}
    </span>
  );
}

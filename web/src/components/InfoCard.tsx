import { motion } from 'framer-motion';
import type { ReactNode } from 'react';
import { SPRING_ENTER, STAGGER_S } from '../lib/motion';
import { ProgressBar } from './ProgressBar';
import './InfoCard.css';

interface InfoCardProps {
  /** Small label above the value, e.g. "내 레벨". */
  label: string;
  /** The headline figure, e.g. "Lv. 3". */
  value: ReactNode;
  /** Optional progress shown as a mint bar on a translucent track. */
  progress?: { value: number; max?: number; label: string };
  /** Position in a list, for the staggered entrance. */
  index?: number;
  children?: ReactNode;
}

/** Navy information card for level, progress and records. No border, no shadow, 24px corners. */
export function InfoCard({ label, value, progress, index = 0, children }: InfoCardProps) {
  return (
    <motion.div
      className="info-card"
      data-testid="info-card"
      initial={{ opacity: 0, y: 16, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ ...SPRING_ENTER, delay: index * STAGGER_S }}
    >
      <p className="info-card-label">{label}</p>
      <p className="info-card-value">{value}</p>
      {progress ? (
        <ProgressBar
          tone="navy"
          value={progress.value}
          max={progress.max ?? 100}
          label={progress.label}
        />
      ) : null}
      {children ? <div className="info-card-note">{children}</div> : null}
    </motion.div>
  );
}

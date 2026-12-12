import { useEffect, type ReactNode } from 'react';
import { Shapes } from '../components/Shapes';
import { MuteButton } from '../components/MuteButton';
import { gradeToBand, type Grade } from '../lib/grade';
import './AppLayout.css';

/** Shared frame for every screen: the mood group of the grade on <html data-grade> and an always-visible mute button. */
export function AppLayout({ grade, children }: { grade: Grade; children: ReactNode }) {
  const band = gradeToBand(grade);
  useEffect(() => {
    document.documentElement.dataset.grade = band;
  }, [band]);
  return (
    <div className="app-layout">
      <Shapes />
      <MuteButton />
      {children}
    </div>
  );
}

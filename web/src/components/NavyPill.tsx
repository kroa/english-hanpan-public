import type { ReactNode } from 'react';
import './NavyPill.css';

/** Navy info pill (result: "+2 · 내 별 128"). Display only. */
export function NavyPill({ children, label }: { children: ReactNode; label: string }) {
  return (
    <p className="navy-pill" aria-label={label} data-testid="navy-pill">
      {children}
    </p>
  );
}

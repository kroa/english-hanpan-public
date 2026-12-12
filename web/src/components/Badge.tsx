import type { ReactNode } from 'react';
import './Badge.css';

/** Small sunshine pill for parent-related notes ("부모님과 함께 열어요"). Not interactive. */
export function Badge({ children }: { children: ReactNode }) {
  return <span className="badge">{children}</span>;
}

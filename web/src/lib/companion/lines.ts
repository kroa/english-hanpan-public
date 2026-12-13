/** Picks a fixed, reviewed companion line (ADR 0023). Deterministic: the same seed gives the same line. Pure. */
import type { AgeBand } from '../ageBand';
import type { CompanionLine, LineTrigger } from '../../data/companion/companionSchema';
import { companionVisible } from './access';

export function pickCompanionLine(lines: readonly CompanionLine[], band: AgeBand, trigger: LineTrigger, seed: number): CompanionLine | null {
  if (!companionVisible(band)) return null;
  const pool = lines.filter((l) => l.trigger === trigger);
  if (pool.length === 0) return null;
  const n = Number.isFinite(seed) ? Math.abs(Math.trunc(seed)) : 0;
  return pool[n % pool.length] ?? null;
}

/** Which line trigger a visit shows: the first visit at level 5, later visits the greeting. */
export function visitTrigger(firstVisit: boolean): LineTrigger {
  return firstVisit ? 'level-5-first-visit' : 'level-8-greeting';
}

/** Which line the room shows by where the dog is and its level. */
export function roomTrigger(spot: 'none' | 'bed' | 'beside', level: number, sleepy: boolean): LineTrigger | null {
  if (spot === 'none') return null;
  if (sleepy) return 'expression-sleepy';
  if (level < 10) return 'level-8-greeting';
  if (spot === 'bed') return 'level-10-spot';
  return level >= 20 ? 'level-20-frame' : 'level-15-stay';
}

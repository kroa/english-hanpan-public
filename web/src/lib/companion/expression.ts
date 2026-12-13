/** Companion expression rules (ADR 0023 3절). Pure. No sad or scolding face exists, a wrong answer never maps to one. */
import type { CompanionExpression } from '../../companion/companionExpressions';
import type { CompanionPlan } from './unlock';

export type CompanionScene = 'idle' | 'knock' | 'visit' | 'placed' | 'levelUp' | 'sticker';

export interface CompanionExpressionInput {
  readonly plan: CompanionPlan;
  readonly scene: CompanionScene;
  /** KST hour 0..23. */
  readonly hour: number;
}

export function companionExpression({ plan, scene, hour }: CompanionExpressionInput): CompanionExpression {
  if (!plan.visible) return 'default';
  if (scene === 'levelUp' || scene === 'sticker') return 'cheer';
  if (scene === 'visit' || scene === 'placed') return 'happy';
  if (scene === 'knock') return 'curious';
  // only `idle` is left here
  if (plan.spot === 'bed' && (hour >= 21 || hour < 7)) return 'sleepy';
  return 'default';
}

/** KST hour of `now`. */
export function kstHour(now: Date): number {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).getUTCHours();
}

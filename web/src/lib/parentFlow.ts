/**
 * Steps of the important actions in the parent corner (명세 3-3, PR4). A waiting password reset is cancelled by entering the old password at the gate (명세 3-4 3번), not here. Pure: the screen shows the current step and runs the
 * effect only when the last step is confirmed. Every action starts with the password; erasing the records asks twice more.
 */
import type { AgeBand } from './ageBand';
import type { Grade } from './grade';

export type FlowKind = 'grade' | 'band' | 'password' | 'clear';
export type FlowStage = 'pin' | 'ask' | 'ask2' | 'setup';
export type FlowEffect = 'grade' | 'band' | 'password' | 'clear';

export interface Flow {
  readonly kind: FlowKind;
  readonly stage: FlowStage;
  /** The grade picked (kind 'grade' only). */
  readonly grade?: Grade;
  /** The age band picked (kind 'band' only). */
  readonly band?: AgeBand;
}

export type FlowEvent = 'pin-ok' | 'yes' | 'setup-done' | 'cancel';

/** Stages in order; the last one's confirmation runs the effect. */
export const FLOW_STAGES: Readonly<Record<FlowKind, readonly FlowStage[]>> = {
  grade: ['pin', 'ask'],
  band: ['pin', 'ask'],
  password: ['pin', 'setup'],
  clear: ['pin', 'ask', 'ask2'],
};

/** Which event confirms a stage. */
const CONFIRMS: Readonly<Record<FlowStage, FlowEvent>> = { pin: 'pin-ok', ask: 'yes', ask2: 'yes', setup: 'setup-done' };

/** Starts the age band change: the password first, then one question (same two steps as the grade change). */
export function startBandFlow(band: AgeBand): Flow {
  return { kind: 'band', stage: 'pin', band };
}

export function startFlow(kind: FlowKind, grade?: Grade): Flow {
  return grade === undefined ? { kind, stage: 'pin' } : { kind, stage: 'pin', grade };
}

/**
 * One step. `cancel` always ends without an effect. Any event that does not confirm the current stage is ignored, so no
 * step can be skipped (a "yes" before the password does nothing).
 */
export function advanceFlow(flow: Flow | null, event: FlowEvent): { readonly flow: Flow | null; readonly effect: FlowEffect | null } {
  if (flow === null) return { flow: null, effect: null };
  if (event === 'cancel') return { flow: null, effect: null };
  if (CONFIRMS[flow.stage] !== event) return { flow, effect: null };
  const stages = FLOW_STAGES[flow.kind];
  const next = stages[stages.indexOf(flow.stage) + 1];
  if (next === undefined) return { flow: null, effect: flow.kind };
  return { flow: { ...flow, stage: next }, effect: null };
}

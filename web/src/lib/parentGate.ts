/**
 * "부모님 확인" gate of the parent corner (명세 parent-corner.md 3절, ADR 0015 4절 + 정책 결정: 4-digit password).
 * Pure: the clock is injected, nothing is stored. Comparing the digits is async (lib/parentPin), so the caller passes the
 * outcome in. This keeps a young child from wandering in by accident; it is not proof of guardianship.
 */
import { PIN_LENGTH, type GateLock } from './parentPin';

/** Wrong passwords in a row before the keypad locks. */
export const GATE_MAX_WRONG = 3;
/** Keypad lock after GATE_MAX_WRONG wrong passwords. */
export const GATE_LOCK_MS = 30_000;
/** How long a passed gate stays open. */
export const GATE_OPEN_MS = 10 * 60_000;

export interface GateState {
  /** Digits typed so far (at most PIN_LENGTH). */
  readonly input: string;
  /** Wrong passwords since the last unlock. */
  readonly wrong: number;
  /** Epoch ms when the keypad unlocks; null when not locked. */
  readonly lockedUntil: number | null;
}

export const START_GATE: GateState = { input: '', wrong: 0, lockedUntil: null };

export function isLocked(state: GateState, now: number): boolean {
  return state.lockedUntil !== null && now < state.lockedUntil;
}

/** Whole seconds left of the lock, rounded up (30 .. 1); 0 when not locked. */
export function lockSecondsLeft(state: GateState, now: number): number {
  return state.lockedUntil !== null && now < state.lockedUntil ? Math.ceil((state.lockedUntil - now) / 1000) : 0;
}

/** After the lock ends the count starts again. Returns the same object when nothing changes. */
export function tickGate(state: GateState, now: number): GateState {
  if (state.lockedUntil === null || now < state.lockedUntil) return state;
  return START_GATE;
}

/** A digit key. Ignored while locked, past the digit limit, or for anything but 0..9. */
export function typeDigit(state: GateState, digit: string, now: number): GateState {
  if (!/^[0-9]$/.test(digit) || isLocked(state, now) || state.input.length >= PIN_LENGTH) return state;
  return { ...state, input: state.input + digit };
}

export function eraseDigit(state: GateState, now: number): GateState {
  if (isLocked(state, now) || state.input === '') return state;
  return { ...state, input: state.input.slice(0, -1) };
}

export type AttemptResult = 'correct' | 'wrong' | 'locked' | 'incomplete';

/**
 * The 4 digits are in and `matches` tells whether they are the password. `correct` resets the count; `wrong` clears the input,
 * and the third wrong one in a row locks the keypad for GATE_LOCK_MS. `incomplete` (fewer than 4 digits) and `locked` change nothing.
 */
export function attemptGate(state: GateState, now: number, matches: boolean): { readonly state: GateState; readonly result: AttemptResult } {
  if (isLocked(state, now)) return { state, result: 'locked' };
  if (state.input.length < PIN_LENGTH) return { state, result: 'incomplete' };
  if (matches) return { state: START_GATE, result: 'correct' };
  const wrong = state.wrong + 1;
  if (wrong >= GATE_MAX_WRONG) return { state: { input: '', wrong, lockedUntil: now + GATE_LOCK_MS }, result: 'wrong' };
  return { state: { ...state, input: '', wrong }, result: 'wrong' };
}

/** True while a passed gate is valid: from the pass up to (not including) GATE_OPEN_MS later. A clock set back closes it. */
export function isGateOpen(passedAt: number | null, now: number): boolean {
  return passedAt !== null && now >= passedAt && now - passedAt < GATE_OPEN_MS;
}

/** Milliseconds until a gate passed at `passedAt` closes; 0 when closed already. */
export function gateMsLeft(passedAt: number | null, now: number): number {
  return isGateOpen(passedAt, now) ? (passedAt as number) + GATE_OPEN_MS - now : 0;
}

/** What is kept on the device: the count and the lock end only (never the digits). Nothing to keep after a clean start. */
export function gateToLock(state: GateState): GateLock | undefined {
  return state.wrong === 0 && state.lockedUntil === null ? undefined : { wrong: state.wrong, lockedUntil: state.lockedUntil };
}

/** The gate after a restart. A lock end further away than GATE_LOCK_MS (clock changed) counts as GATE_LOCK_MS from now; an ended lock is gone. */
export function gateFromLock(lock: GateLock | undefined, now: number): GateState {
  if (!lock) return START_GATE;
  const wrong = Math.min(lock.wrong, GATE_MAX_WRONG);
  if (lock.lockedUntil === null) return wrong === 0 ? START_GATE : { input: '', wrong, lockedUntil: null };
  if (now >= lock.lockedUntil) return START_GATE;
  return { input: '', wrong, lockedUntil: Math.min(lock.lockedUntil, now + GATE_LOCK_MS) };
}

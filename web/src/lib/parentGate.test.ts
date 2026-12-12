import { describe, expect, it } from 'vitest';
import {
  GATE_LOCK_MS,
  GATE_MAX_WRONG,
  GATE_OPEN_MS,
  START_GATE,
  attemptGate,
  gateFromLock,
  gateToLock,
  eraseDigit,
  gateMsLeft,
  isGateOpen,
  isLocked,
  lockSecondsLeft,
  tickGate,
  typeDigit,
  type GateState,
} from './parentGate';

const T0 = 1_000_000;
const typeAll = (state: GateState, digits: string, now = T0) => digits.split('').reduce((s, d) => typeDigit(s, d, now), state);

describe('typing', () => {
  it('takes at most 4 digits and ignores everything but 0..9', () => {
    expect(typeAll(START_GATE, '1a2 34').input).toBe('1234');
    expect(typeAll(START_GATE, '123456').input).toBe('1234');
    expect(typeDigit(START_GATE, '12', T0).input).toBe('');
    expect(typeDigit(START_GATE, '', T0).input).toBe('');
  });
  it('erases one digit at a time', () => {
    const s = typeAll(START_GATE, '123');
    expect(eraseDigit(s, T0).input).toBe('12');
    expect(eraseDigit(START_GATE, T0)).toBe(START_GATE);
  });
});

describe('attemptGate', () => {
  it('fewer than 4 digits is "incomplete" and changes nothing', () => {
    const s = typeAll(START_GATE, '123');
    expect(attemptGate(s, T0, true)).toEqual({ state: s, result: 'incomplete' });
  });

  it('a match is "correct" and resets the count', () => {
    const s: GateState = { input: '1234', wrong: 2, lockedUntil: null };
    expect(attemptGate(s, T0, true)).toEqual({ state: START_GATE, result: 'correct' });
  });

  it('a wrong password clears the input and counts; the 3rd in a row locks for 30 seconds', () => {
    let s = START_GATE;
    for (let i = 1; i < GATE_MAX_WRONG; i += 1) {
      const out = attemptGate(typeAll(s, '9999'), T0, false);
      expect(out.result).toBe('wrong');
      expect(out.state).toEqual({ input: '', wrong: i, lockedUntil: null });
      s = out.state;
    }
    const last = attemptGate(typeAll(s, '9999'), T0, false);
    expect(last.result).toBe('wrong');
    expect(last.state).toEqual({ input: '', wrong: GATE_MAX_WRONG, lockedUntil: T0 + GATE_LOCK_MS });
    expect(isLocked(last.state, T0)).toBe(true);
  });

  it('while locked: no typing, no erasing, no attempt, and the seconds count down (30 .. 1)', () => {
    const locked: GateState = { input: '12', wrong: 3, lockedUntil: T0 + GATE_LOCK_MS };
    expect(typeDigit(locked, '5', T0)).toBe(locked);
    expect(eraseDigit(locked, T0)).toBe(locked);
    expect(attemptGate({ ...locked, input: '1234' }, T0, true).result).toBe('locked');
    expect(lockSecondsLeft(locked, T0)).toBe(30);
    expect(lockSecondsLeft(locked, T0 + 1)).toBe(30);
    expect(lockSecondsLeft(locked, T0 + 29_000)).toBe(1);
    expect(lockSecondsLeft(locked, T0 + 29_999)).toBe(1);
    expect(lockSecondsLeft(locked, T0 + 30_000)).toBe(0);
    expect(lockSecondsLeft(START_GATE, T0)).toBe(0);
  });

  it('unlocks exactly at 30 seconds with a fresh count', () => {
    const locked: GateState = { input: '', wrong: 3, lockedUntil: T0 + GATE_LOCK_MS };
    expect(tickGate(locked, T0 + GATE_LOCK_MS - 1)).toBe(locked);
    expect(isLocked(locked, T0 + GATE_LOCK_MS - 1)).toBe(true);
    expect(tickGate(locked, T0 + GATE_LOCK_MS)).toEqual(START_GATE);
    expect(isLocked(locked, T0 + GATE_LOCK_MS)).toBe(false);
    expect(tickGate(START_GATE, T0)).toBe(START_GATE);
  });

  it('wrong answers must be in a row: after the lock the count starts again', () => {
    const locked = attemptGate(typeAll({ input: '', wrong: 2, lockedUntil: null }, '1111'), T0, false).state;
    const next = tickGate(locked, T0 + GATE_LOCK_MS);
    const again = attemptGate(typeAll(next, '1111', T0 + GATE_LOCK_MS), T0 + GATE_LOCK_MS, false);
    expect(again.state).toEqual({ input: '', wrong: 1, lockedUntil: null });
  });
});

describe('isGateOpen (10 minutes, time injected)', () => {
  it('is closed before any pass', () => {
    expect(isGateOpen(null, T0)).toBe(false);
    expect(gateMsLeft(null, T0)).toBe(0);
  });
  it('is open from the pass until exactly 10 minutes later', () => {
    expect(isGateOpen(T0, T0)).toBe(true);
    expect(isGateOpen(T0, T0 + GATE_OPEN_MS - 1)).toBe(true);
    expect(isGateOpen(T0, T0 + GATE_OPEN_MS)).toBe(false);
    expect(isGateOpen(T0, T0 + GATE_OPEN_MS + 1)).toBe(false);
  });
  it('a clock set back closes it', () => {
    expect(isGateOpen(T0, T0 - 1)).toBe(false);
  });
  it('gateMsLeft counts down to 0', () => {
    expect(gateMsLeft(T0, T0)).toBe(GATE_OPEN_MS);
    expect(gateMsLeft(T0, T0 + GATE_OPEN_MS - 1)).toBe(1);
    expect(gateMsLeft(T0, T0 + GATE_OPEN_MS)).toBe(0);
  });
});

describe('lock kept across a restart (acceptance 8, 11)', () => {
  it('stores only the count and the lock end, and nothing for a clean gate', () => {
    expect(gateToLock(START_GATE)).toBeUndefined();
    expect(gateToLock({ input: '12', wrong: 1, lockedUntil: null })).toEqual({ wrong: 1, lockedUntil: null });
    expect(gateToLock({ input: '', wrong: 3, lockedUntil: T0 + 5 })).toEqual({ wrong: 3, lockedUntil: T0 + 5 });
  });
  it('restores a running lock and drops an ended one (boundary: the end itself is open)', () => {
    const lock = { wrong: 3, lockedUntil: T0 + 10_000 };
    expect(gateFromLock(lock, T0)).toEqual({ input: '', wrong: 3, lockedUntil: T0 + 10_000 });
    expect(gateFromLock(lock, T0 + 9_999).lockedUntil).toBe(T0 + 10_000);
    expect(gateFromLock(lock, T0 + 10_000)).toEqual(START_GATE);
  });
  it('a lock end too far away (clock set back) is cut to 30 seconds', () => {
    expect(gateFromLock({ wrong: 3, lockedUntil: T0 + 10 * GATE_LOCK_MS }, T0).lockedUntil).toBe(T0 + GATE_LOCK_MS);
  });
  it('keeps a plain count and handles no record', () => {
    expect(gateFromLock({ wrong: 2, lockedUntil: null }, T0)).toEqual({ input: '', wrong: 2, lockedUntil: null });
    expect(gateFromLock({ wrong: 0, lockedUntil: null }, T0)).toEqual(START_GATE);
    expect(gateFromLock(undefined, T0)).toEqual(START_GATE);
    expect(gateFromLock({ wrong: 99, lockedUntil: null }, T0).wrong).toBe(GATE_MAX_WRONG);
  });
});

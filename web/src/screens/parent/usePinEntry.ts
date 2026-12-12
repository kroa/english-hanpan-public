/** Typing and checking the parent password, shared by the gate sheet and the re-confirm sheet (명세 3-3: one count, one lock). */
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  attemptGate,
  eraseDigit,
  gateFromLock,
  gateToLock,
  isLocked,
  lockSecondsLeft,
  tickGate,
  typeDigit,
  type GateState,
} from '../../lib/parentGate';
import { PIN_LENGTH, browserPinCrypto, verifyPin, type ParentData, type PinCrypto } from '../../lib/parentPin';
import { useAppStore } from '../dataContext';

/** The record with the lock replaced (or removed when the gate is clean). */
export function withLock(data: ParentData, gate: GateState): ParentData {
  const lock = gateToLock(gate);
  return {
    ...(data.pin ? { pin: data.pin } : {}),
    ...(data.resetAt !== undefined ? { resetAt: data.resetAt } : {}),
    ...(lock ? { lock } : {}),
  };
}

export interface PinEntry {
  readonly crypto: PinCrypto | null;
  readonly data: ParentData;
  /** Replaces the stored parent record (memory and device). */
  readonly save: (next: ParentData) => void;
  readonly now: number;
  readonly setNow: (now: number) => void;
  readonly gate: GateState;
  readonly locked: boolean;
  readonly secondsLeft: number;
  readonly busy: boolean;
  readonly missed: boolean;
  /** Changes on every wrong answer (restarts the shake). */
  readonly tries: number;
  readonly type: (digit: string) => void;
  readonly erase: () => void;
  readonly submit: () => Promise<void>;
}

/**
 * `onCorrect` runs once the typed digits match. The attempt is counted and saved BEFORE the (slow) check starts, so a reload
 * in the middle cannot hide a wrong guess (보안 점검 2026-12-02); a match then takes the count back.
 */
export function usePinEntry(onCorrect: (now: number, api: { data: ParentData; save: (next: ParentData) => void }) => void, cryptoOverride?: PinCrypto | null): PinEntry {
  const store = useAppStore();
  const crypto = useMemo(() => (cryptoOverride === undefined ? browserPinCrypto() : cryptoOverride), [cryptoOverride]);
  const [data, setData] = useState<ParentData>(() => store.loadParent());
  const dataRef = useRef(data);
  const [now, setNow] = useState(() => Date.now());
  const [gate, setGate] = useState<GateState>(() => gateFromLock(data.lock, Date.now()));
  const [tries, setTries] = useState(0);
  const [missed, setMissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const locked = isLocked(gate, now);

  const save = (next: ParentData) => {
    dataRef.current = next;
    setData(next);
    store.saveParent(next);
  };

  // Keeps the stored count and lock end equal to the gate (a restart does not give the keypad back).
  useEffect(() => {
    const want = gateToLock(gate);
    if (JSON.stringify(want) !== JSON.stringify(dataRef.current.lock)) {
      const next = withLock(dataRef.current, gate);
      dataRef.current = next;
      store.saveParent(next);
    }
  }, [gate, store]);

  // While locked, count down and open the keypad again at 0.
  useEffect(() => {
    if (gate.lockedUntil === null) return;
    const timer = window.setInterval(() => {
      const at = Date.now();
      setNow(at);
      setGate((s) => tickGate(s, at));
    }, 250);
    return () => {
      window.clearInterval(timer);
    };
  }, [gate.lockedUntil]);

  const type = (digit: string) => {
    const at = Date.now();
    setNow(at);
    setMissed(false);
    setGate((s) => typeDigit(s, digit, at));
  };
  const erase = () => {
    const at = Date.now();
    setNow(at);
    setGate((s) => eraseDigit(s, at));
  };

  const submit = async () => {
    const pin = dataRef.current.pin;
    if (busy || !crypto || !pin) return;
    const at = Date.now();
    setNow(at);
    if (isLocked(gate, at) || gate.input.length < PIN_LENGTH) return;
    // Count it as wrong first and save that; only a match undoes it.
    const pending = attemptGate(gate, at, false).state;
    const stored = withLock(dataRef.current, pending);
    dataRef.current = stored;
    store.saveParent(stored);
    setBusy(true);
    let matches: boolean;
    try {
      matches = await verifyPin(pin, gate.input, crypto);
    } catch {
      matches = false;
    }
    setBusy(false);
    const done = Date.now();
    setNow(done);
    if (matches) {
      const clean = attemptGate(gate, done, true).state;
      setGate(clean);
      // Written now, not by the effect: the caller may close this screen at once, and the pre-counted attempt must not stay.
      const taken = withLock(dataRef.current, clean);
      dataRef.current = taken;
      store.saveParent(taken);
      onCorrect(done, { data: taken, save });
      return;
    }
    setGate(pending);
    setMissed(true);
    setTries((n) => n + 1);
  };

  return {
    crypto,
    data,
    save,
    now,
    setNow,
    gate,
    locked,
    secondsLeft: lockSecondsLeft(gate, now),
    busy,
    missed,
    tries,
    type,
    erase,
    submit,
  };
}

import { webcrypto } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  PIN_ITERATIONS,
  RESET_WAIT_MS,
  createPinRecord,
  formatWait,
  isEasyPin,
  isPin,
  isPinRecord,
  dotDate,
  resetState,
  verifyPin,
  type PinCrypto,
} from './parentPin';

const crypto: PinCrypto = {
  subtle: webcrypto.subtle as unknown as SubtleCrypto,
  randomBytes: (n) => webcrypto.getRandomValues(new Uint8Array(n)),
};
const fixed = (byte: number): PinCrypto => ({ ...crypto, randomBytes: (n) => new Uint8Array(n).fill(byte) });

describe('isPin', () => {
  it.each(['0000', '1234', '9999'])('accepts %s', (v) => {
    expect(isPin(v)).toBe(true);
  });
  it.each(['', '123', '12345', '12a4', ' 123', '１２３４', 1234, null])('rejects %s', (v) => {
    expect(isPin(v)).toBe(false);
  });
});

describe('isEasyPin (hint only)', () => {
  it.each(['0000', '1111', '9999', '1234', '2345', '6789', '4321', '9876', '3210'])('%s is easy', (v) => {
    expect(isEasyPin(v)).toBe(true);
  });
  it.each(['1235', '1243', '4820', '1212', '0123x', '123', '9012'])('%s is not', (v) => {
    expect(isEasyPin(v)).toBe(false);
  });
});

describe('PIN record', () => {
  it('stores salt + hash + day, never the digits', async () => {
    const record = await createPinRecord('4821', '2026-12-02', crypto);
    expect(record.iterations).toBe(PIN_ITERATIONS);
    expect(record.setOn).toBe('2026-12-02');
    expect(record.salt).toMatch(/^[0-9a-f]{32}$/);
    expect(record.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(isPinRecord(record)).toBe(true);
    expect(JSON.stringify(record)).not.toContain('4821');
  });

  it('verifies the right digits and refuses every other', async () => {
    const record = await createPinRecord('4821', '2026-12-02', crypto);
    expect(await verifyPin(record, '4821', crypto)).toBe(true);
    for (const wrong of ['4822', '0000', '1284', '482', '48211', 'abcd', '']) {
      expect(await verifyPin(record, wrong, crypto)).toBe(false);
    }
  });

  it('the same digits give different hashes with different salts, and the same hash with the same salt', async () => {
    const a = await createPinRecord('1111', '2026-12-02', fixed(1));
    const b = await createPinRecord('1111', '2026-12-02', fixed(2));
    const a2 = await createPinRecord('1111', '2026-12-02', fixed(1));
    expect(a.hash).not.toBe(b.hash);
    expect(a.hash).toBe(a2.hash);
  });

  it('rejects a bad pin or day when creating', async () => {
    await expect(createPinRecord('12', '2026-12-02', crypto)).rejects.toThrow(RangeError);
    await expect(createPinRecord('1234', '2026-02-30', crypto)).rejects.toThrow(RangeError);
  });

  it('isPinRecord rejects damaged records', async () => {
    const ok = await createPinRecord('1234', '2026-12-02', crypto);
    const bad: unknown[] = [
      null,
      'x',
      [],
      { ...ok, salt: 'zz'.repeat(16) },
      { ...ok, salt: ok.salt.slice(2) },
      { ...ok, hash: ok.hash.toUpperCase() },
      { ...ok, hash: ok.hash.slice(1) },
      { ...ok, iterations: 9_999 },
      { ...ok, iterations: 1_000_001 },
      { ...ok, iterations: 100_000.5 },
      { ...ok, iterations: '100000' },
      { ...ok, setOn: '2026-13-01' },
      { ...ok, setOn: undefined },
    ];
    for (const value of bad) expect(isPinRecord(value)).toBe(false);
    expect(isPinRecord({ ...ok, iterations: 10_000 })).toBe(true);
    expect(isPinRecord({ ...ok, iterations: 1_000_000 })).toBe(true);
  });
});

describe('resetState (24 hours, time injected)', () => {
  const T = 5_000_000_000;
  it('not asked', () => {
    expect(resetState(undefined, T)).toEqual({ kind: 'none' });
  });
  it('right after the request the whole 24 hours are left', () => {
    expect(resetState(T, T)).toEqual({ kind: 'waiting', msLeft: RESET_WAIT_MS });
  });
  it('1 ms before 24 hours: still waiting, 1 ms left', () => {
    expect(resetState(T, T + RESET_WAIT_MS - 1)).toEqual({ kind: 'waiting', msLeft: 1 });
  });
  it('exactly 24 hours and after: ready', () => {
    expect(resetState(T, T + RESET_WAIT_MS)).toEqual({ kind: 'ready' });
    expect(resetState(T, T + RESET_WAIT_MS + 1)).toEqual({ kind: 'ready' });
  });
  it('a clock set back never makes the wait longer than 24 hours', () => {
    expect(resetState(T, T - 60_000)).toEqual({ kind: 'waiting', msLeft: RESET_WAIT_MS });
  });
});

describe('wording helpers', () => {
  it('formatWait rounds minutes up and never shows 0', () => {
    expect(formatWait(RESET_WAIT_MS)).toBe('24시간');
    expect(formatWait(RESET_WAIT_MS - 1)).toBe('24시간');
    expect(formatWait(23 * 3_600_000 + 59 * 60_000)).toBe('23시간 59분');
    expect(formatWait(90 * 60_000)).toBe('1시간 30분');
    expect(formatWait(60_000)).toBe('1분');
    expect(formatWait(1)).toBe('1분');
    expect(formatWait(0)).toBe('1분');
  });
  it('dotDate (acceptance 18: YYYY.MM.DD)', () => {
    expect(dotDate('2026-12-02')).toBe('2026.12.02');
  });
});

/**
 * Parent password (4 digits) for the parent corner (정책 결정, 명세 parent-corner.md 3절). The digits are never stored:
 * only a random salt and a PBKDF2-SHA-256 hash plus the KST day it was set. Web Crypto is injected, so tests run in Node.
 *
 * Honest limit: 4 digits are only 10,000 guesses, so the hash cannot stop someone who copies the device storage. It keeps
 * the digits out of plain sight; the gate itself is "a child does not wander in by accident", not proof of a guardian.
 * Turning the device clock forward also shortens the 24-hour reset wait and the 30-second lock (accepted for the same
 * reason, 보안 점검 2026-12-02).
 */
import { isDayKey } from './time';

export const PIN_LENGTH = 4;
/** PBKDF2 rounds for new records (still quick on a phone; the stored record names its own count). */
export const PIN_ITERATIONS = 100_000;
/** Accepted range for a stored count, so a damaged record cannot freeze the phone. */
export const PIN_ITERATIONS_MIN = 10_000;
export const PIN_ITERATIONS_MAX = 1_000_000;
/** "비밀번호 다시 정하기" works only this long after it was asked for. */
export const RESET_WAIT_MS = 24 * 60 * 60 * 1000;

export interface PinRecord {
  /** 16 random bytes, 32 hex characters. */
  readonly salt: string;
  /** PBKDF2-SHA-256 of the digits, 64 hex characters. */
  readonly hash: string;
  readonly iterations: number;
  /** KST day the password was set ("비밀번호 설정일"). */
  readonly setOn: string;
}

/** Wrong passwords in a row and the lock end, kept so a restart does not give the keypad back (정책 결정). */
export interface GateLock {
  readonly wrong: number;
  /** Epoch ms the lock ends; null while only counting. */
  readonly lockedUntil: number | null;
}

/** The parent record on this device. Each field is optional and dropped alone when it is damaged. */
export interface ParentData {
  readonly pin?: PinRecord;
  /** Epoch ms of the "비밀번호를 잊었어요" request; a new password is allowed from this + RESET_WAIT_MS. */
  readonly resetAt?: number;
  readonly lock?: GateLock;
}

export interface PinCrypto {
  readonly subtle: SubtleCrypto;
  readonly randomBytes: (length: number) => Uint8Array;
}

/** The browser's Web Crypto, or null where it is missing (non-secure pages): the password then cannot be used at all. */
export function browserPinCrypto(): PinCrypto | null {
  const c = (globalThis as { crypto?: Partial<Crypto> }).crypto;
  if (!c?.subtle || typeof c.getRandomValues !== 'function') return null;
  const subtle = c.subtle;
  const getRandomValues = c.getRandomValues.bind(c);
  return { subtle, randomBytes: (length) => getRandomValues(new Uint8Array(length)) };
}

export const isPin = (value: unknown): value is string => typeof value === 'string' && /^[0-9]{4}$/.test(value);

/** 1111, 1234, 4321, 0000 ...: the setup screen only hints, it never blocks (정책 결정). */
export function isEasyPin(pin: string): boolean {
  if (!isPin(pin)) return false;
  if (/^(\d)\1{3}$/.test(pin)) return true;
  const d = pin.split('').map(Number);
  const step = (d[1] as number) - (d[0] as number);
  return (step === 1 || step === -1) && d.every((n, i) => i === 0 || n - (d[i - 1] as number) === step);
}

const HEX = /^[0-9a-f]+$/;
const isHex = (value: unknown, length: number): value is string =>
  typeof value === 'string' && value.length === length && HEX.test(value);

/** Shape check for a stored record; anything else is dropped by the storage layer. */
export function isPinRecord(value: unknown): value is PinRecord {
  if (typeof value !== 'object' || value === null) return false;
  const r = value as Record<string, unknown>;
  return (
    isHex(r.salt, 32) &&
    isHex(r.hash, 64) &&
    typeof r.iterations === 'number' &&
    Number.isInteger(r.iterations) &&
    r.iterations >= PIN_ITERATIONS_MIN &&
    r.iterations <= PIN_ITERATIONS_MAX &&
    isDayKey(r.setOn)
  );
}

const toHex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
function fromHex(hex: string): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i += 1) out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  return out;
}

async function derive(pin: string, saltHex: string, iterations: number, subtle: SubtleCrypto): Promise<string> {
  const key = await subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(saltHex), iterations }, key, 256);
  return toHex(new Uint8Array(bits));
}

/** New record for `pin` (4 digits) set on KST day `setOn`. */
export async function createPinRecord(pin: string, setOn: string, crypto: PinCrypto): Promise<PinRecord> {
  if (!isPin(pin)) throw new RangeError('pin must be 4 digits');
  if (!isDayKey(setOn)) throw new RangeError('setOn must be a day key');
  const salt = toHex(crypto.randomBytes(16));
  return { salt, hash: await derive(pin, salt, PIN_ITERATIONS, crypto.subtle), iterations: PIN_ITERATIONS, setOn };
}

/** True when `pin` matches the record. Compares the whole hash without stopping at the first difference. */
export async function verifyPin(record: PinRecord, pin: string, crypto: PinCrypto): Promise<boolean> {
  if (!isPin(pin)) return false;
  const hash = await derive(pin, record.salt, record.iterations, crypto.subtle);
  let diff = hash.length ^ record.hash.length;
  for (let i = 0; i < hash.length; i += 1) diff |= hash.charCodeAt(i) ^ (record.hash.charCodeAt(i) || 0);
  return diff === 0;
}

export type ResetState =
  | { readonly kind: 'none' }
  | { readonly kind: 'waiting'; readonly msLeft: number }
  | { readonly kind: 'ready' };

/** Where "비밀번호 다시 정하기" stands: not asked, waiting (time left), or allowed from exactly 24 hours after the request. */
export function resetState(resetAt: number | undefined, now: number): ResetState {
  if (resetAt === undefined) return { kind: 'none' };
  const elapsed = now - resetAt;
  if (elapsed >= RESET_WAIT_MS) return { kind: 'ready' };
  // A clock set back never makes the wait longer than 24 hours.
  return { kind: 'waiting', msLeft: Math.min(RESET_WAIT_MS, RESET_WAIT_MS - elapsed) };
}

/** "23시간 59분", "12분", "1분 미만" for the waiting line. Minutes round up, so it never shows 0 while waiting. */
export function formatWait(msLeft: number): string {
  const minutes = Math.max(1, Math.ceil(msLeft / 60_000));
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${String(m)}분`;
  return m === 0 ? `${String(h)}시간` : `${String(h)}시간 ${String(m)}분`;
}

/** "2026.12.02" from a day key (비밀번호 설정일). */
export function dotDate(day: string): string {
  return day.replaceAll('-', '.');
}

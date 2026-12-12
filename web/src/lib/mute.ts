/** Mute preference persisted in localStorage. Storage access may throw (private mode), so it is guarded. */

export const MUTE_STORAGE_KEY = 'hanpan:muted';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

export function readMuted(storage: ReadableStorage | null | undefined): boolean {
  if (!storage) {
    return false;
  }
  try {
    return storage.getItem(MUTE_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeMuted(storage: WritableStorage | null | undefined, muted: boolean): boolean {
  if (!storage) {
    return false;
  }
  try {
    storage.setItem(MUTE_STORAGE_KEY, muted ? '1' : '0');
    return true;
  } catch {
    return false;
  }
}

/** Safe accessor: reading window.localStorage itself can throw. */
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

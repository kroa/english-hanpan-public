/**
 * The only device-storage API screens know (ADR 0009 4절). localStorage lives behind this module;
 * when it is missing or a write fails, the store keeps working from memory so the app never stops.
 */
import { EMPTY_USAGE, type Usage } from '../lib/access/dailyPlays';
import { emptyProgress, type DictMode, type Progress } from '../lib/learning';
import type { ParentData } from '../lib/parentPin';
import { canChangeAgeBand, isElementary, type AgeBand } from '../lib/ageBand';
import { changeAgeBandChecked, type Profile } from '../lib/profile';
import {
  backupKey,
  migrationBackupKey,
  parseParent,
  PARENT_KEY,
  parseProfile,
  parseProgress,
  parseUsage,
  PROFILE_KEY,
  progressKey,
  serializeParent,
  serializeProfile,
  serializeProgress,
  serializeUsage,
  usageKey,
  type ParseResult,
} from './schema';

export type SaveResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly reason: 'unavailable' | 'quota' | 'read_only' | 'not_allowed' };

export interface ProfileStore {
  /** The saved profile, or null on first run (missing, corrupt, or written by a newer app version). */
  loadProfile(): Profile | null;
  /** Always updates the in-memory copy; reports whether the device copy was written too. */
  saveProfile(profile: Profile): SaveResult;
  /**
   * The only door to a different age band (T166b). Loads the saved profile, applies `changeAgeBandChecked` and saves it;
   * 'not_allowed' when the rule says no (the parent screen is not unlocked) or there is no saved profile.
   */
  changeAgeBand(ageBand: AgeBand, parentUnlocked: boolean): ChangeBandResult;
  /**
   * The door for a NEW profile (first-run setup). Middle, high and adult profiles on a device that already has a parent
   * password need `parentConfirmed` (the old password was entered, or a new one was just made in this setup);
   * 'not_allowed' otherwise. Elementary profiles and password-less devices are not asked.
   */
  createProfile(profile: Profile, parentConfirmed: boolean): SaveResult;
}

export type ChangeBandResult =
  | { readonly ok: true; readonly profile: Profile }
  | { readonly ok: false; readonly reason: 'unavailable' | 'quota' | 'read_only' | 'not_allowed' };

export interface AppStore extends ProfileStore {
  /** Stars, attendance, word and day stats of one profile; empty when missing, corrupt or newer. */
  loadProgress(profileId: string): Progress;
  saveProgress(profileId: string, progress: Progress): SaveResult;
  /** Dictation input choice of one profile (ADR 0018 9절): 'keyboard', or null for handwriting (the field goes). Other fields stay. */
  setDictMode(profileId: string, mode: DictMode | null): SaveResult;
  /** Finished plays of one profile (lib/access/dailyPlays); EMPTY_USAGE when missing, corrupt or newer. */
  loadUsage(profileId: string): Usage;
  saveUsage(profileId: string, usage: Usage): SaveResult;
  /** "학습 기록 지우기" (PR4): stars, stickers, items, words, days and today's plays of this profile go back to empty. The profile and the parent record stay. */
  clearProgress(profileId: string): { readonly progress: SaveResult; readonly usage: SaveResult };
  /** Parent password record, reset request and lock count of this device (ADR 0015); {} when missing, corrupt or newer. */
  loadParent(): ParentData;
  saveParent(data: ParentData): SaveResult;
}

export interface AppStoreOptions {
  /** Asks the browser not to evict our data; called once, on the first save that reaches the device. */
  requestPersist?: () => void;
}

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'> & Partial<Pick<Storage, 'removeItem'>>;

function isQuotaError(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'QuotaExceededError';
}

/**
 * `migrated: true`: the raw value was an older version; the cell rewrites it as the current version and keeps
 * `backup` (validated fields only, size-capped; null = keep nothing) under the migration backup key.
 */
type CodecResult<T> = ParseResult<T> | { readonly ok: true; readonly value: T; readonly migrated: boolean; readonly backup: string | null };

interface Codec<T> {
  readonly parse: (raw: string | null) => CodecResult<T>;
  readonly serialize: (value: T) => string;
}

/** Maximum length of a corrupt raw value copied to `hanpan:backup:<key>` so oversized junk cannot fill localStorage. */
export const MAX_CORRUPT_BACKUP_CHARS = 65_536;

/**
 * One storage key with the shared rules (ADR 0009 4절): read once, then serve from memory;
 * corrupt -> back up the raw value once and start from the fallback; newer_version -> never write the key
 * this session (data kept); missing storage or a failed write -> keep working from memory.
 */
function createCell<T>(
  storage: KeyValueStorage | null,
  key: string,
  codec: Codec<T>,
  fallback: T,
  onWritten: () => void,
) {
  let memory: T = fallback;
  let loaded = false;
  let readOnly = false;

  // Keep the validated old-version fields once (never overwrite an existing migration backup, never touch the
  // corrupt-copy key), then rewrite as the current version. A failed write is fine: memory is already correct
  // and the next start migrates again with the same result.
  const migrate = (backup: string | null) => {
    try {
      const target = migrationBackupKey(key);
      if (backup !== null && storage?.getItem(target) === null) storage.setItem(target, backup);
    } catch {
      // best effort
    }
    try {
      storage?.setItem(key, codec.serialize(memory));
    } catch {
      // retry on the next start
    }
  };

  const load = (): T => {
    if (loaded) return memory;
    loaded = true;
    let raw: string | null;
    try {
      raw = storage ? storage.getItem(key) : null;
    } catch {
      raw = null;
    }
    const result = codec.parse(raw);
    if (result.ok) {
      memory = result.value;
      if ('migrated' in result && result.migrated && raw !== null && storage) migrate(result.backup);
    } else if (result.reason === 'corrupt' && raw !== null && storage) {
      try {
        storage.setItem(backupKey(key), raw.slice(0, MAX_CORRUPT_BACKUP_CHARS));
      } catch {
        // Backup is best effort; start fresh either way.
      }
    } else if (result.reason === 'newer_version') {
      readOnly = true;
    }
    return memory;
  };

  const save = (value: T): SaveResult => {
    load();
    memory = value;
    if (readOnly) return { ok: false, reason: 'read_only' };
    if (!storage) return { ok: false, reason: 'unavailable' };
    try {
      storage.setItem(key, codec.serialize(value));
    } catch (error) {
      return { ok: false, reason: isQuotaError(error) ? 'quota' : 'unavailable' };
    }
    onWritten();
    return { ok: true };
  };

  return { load, save };
}

const profileCodec: Codec<Profile | null> = {
  parse: (raw) => {
    const result = parseProfile(raw);
    return result.ok ? { ok: true, value: result.value.profile, migrated: result.value.migrated, backup: result.value.backup } : result;
  },
  serialize: (profile) => (profile ? serializeProfile(profile) : ''),
};
const progressCodec: Codec<Progress> = { parse: parseProgress, serialize: serializeProgress };
const usageCodec: Codec<Usage> = { parse: parseUsage, serialize: serializeUsage };
const parentCodec: Codec<ParentData> = { parse: parseParent, serialize: serializeParent };

export function createAppStore(storage: KeyValueStorage | null, options: AppStoreOptions = {}): AppStore {
  let persistRequested = false;
  const onWritten = () => {
    if (persistRequested) return;
    persistRequested = true;
    options.requestPersist?.();
  };

  const profile = createCell(storage, PROFILE_KEY, profileCodec, null, onWritten);
  const parent = createCell(storage, PARENT_KEY, parentCodec, {}, onWritten);
  const progress = new Map<string, ReturnType<typeof createCell<Progress>>>();
  const usage = new Map<string, ReturnType<typeof createCell<Usage>>>();
  const progressCell = (id: string) => {
    let cell = progress.get(id);
    if (!cell) {
      cell = createCell(storage, progressKey(id), progressCodec, emptyProgress(), onWritten);
      progress.set(id, cell);
    }
    return cell;
  };
  const usageCell = (id: string) => {
    let cell = usage.get(id);
    if (!cell) {
      cell = createCell(storage, usageKey(id), usageCodec, EMPTY_USAGE, onWritten);
      usage.set(id, cell);
    }
    return cell;
  };

  // The grade question ("N학년이 맞나요?") is done once a profile without `confirmGrade` is saved over one that had
  // it (lib/profile confirmCurrentGrade / changeGrade). From then on the migration backup is not needed: delete it.
  const saveProfile = (p: Profile): SaveResult => {
    // A different band that needs the parent screen cannot come through here (the checked door is `changeAgeBand`).
    const saved = profile.load();
    if (saved && !canChangeAgeBand(saved.ageBand, p.ageBand, false)) return { ok: false, reason: 'not_allowed' };
    // A new middle/high/adult profile on a device with a parent password comes through `createProfile` only.
    if (!saved && !isElementary(p.ageBand) && parent.load().pin !== undefined) return { ok: false, reason: 'not_allowed' };
    const pending = profile.load()?.confirmGrade === true;
    const result = profile.save(p);
    if (result.ok && pending && p.confirmGrade !== true) {
      try {
        storage?.removeItem?.(migrationBackupKey(PROFILE_KEY));
      } catch {
        // best effort
      }
    }
    return result;
  };

  const createProfile = (p: Profile, parentConfirmed: boolean): SaveResult => {
    if (profile.load()) return saveProfile(p); // not a new profile: the usual rules
    if (!isElementary(p.ageBand) && parent.load().pin !== undefined && !parentConfirmed) return { ok: false, reason: 'not_allowed' };
    return profile.save(p);
  };

  const changeAgeBand = (ageBand: AgeBand, parentUnlocked: boolean): ChangeBandResult => {
    const saved = profile.load();
    const next = saved ? changeAgeBandChecked(saved, ageBand, parentUnlocked) : null;
    if (!next) return { ok: false, reason: 'not_allowed' };
    const result = profile.save(next);
    return result.ok ? { ok: true, profile: next } : result;
  };

  return {
    loadProfile: profile.load,
    saveProfile,
    changeAgeBand,
    createProfile,
    loadProgress: (id) => progressCell(id).load(),
    saveProgress: (id, value) => progressCell(id).save(value),
    setDictMode: (id, mode) => {
      const current = progressCell(id).load();
      const rest = Object.fromEntries(Object.entries(current).filter(([k]) => k !== 'dictMode')) as Progress;
      return progressCell(id).save(mode === null ? rest : { ...rest, dictMode: mode });
    },
    loadUsage: (id) => usageCell(id).load(),
    saveUsage: (id, value) => usageCell(id).save(value),
    clearProgress: (id) => ({ progress: progressCell(id).save(emptyProgress()), usage: usageCell(id).save(EMPTY_USAGE) }),
    loadParent: parent.load,
    saveParent: parent.save,
  };
}

/** Safe accessor: reading window.localStorage itself can throw (blocked storage, some private modes). */
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** navigator.storage.persist(), ignoring absence and failure. */
export function requestPersistentStorage(): void {
  try {
    // navigator.storage is missing on insecure origins and some older browsers, despite the DOM typing.
    const manager = typeof navigator === 'undefined' ? undefined : (navigator as { storage?: Partial<StorageManager> }).storage;
    void manager?.persist?.().catch(() => undefined);
  } catch {
    // ignore
  }
}

export function createBrowserAppStore(): AppStore {
  return createAppStore(browserStorage(), { requestPersist: requestPersistentStorage });
}

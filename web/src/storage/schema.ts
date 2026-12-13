/** Versioned records in device storage (ADR 0009 4절 + 개정 메모: one profile, progress and usage per profile). Pure. */
import type { Usage } from '../lib/access/dailyPlays';
import { gradeFromLegacyBand, isGrade } from '../lib/grade';
import { COURSE_DONE_COURSES_MAX, COURSE_DONE_UNITS_MAX, COURSE_ID_PATTERN, COURSE_REVIEW_ID_MAX_LENGTH, COURSE_REVIEW_MAX, UNIT_ITEM_ID_PATTERN } from '../data/courseSchema';
import type { CourseDone } from '../lib/course/unlock';
import { isDictMode, type DayStat, type GameDayStat, type Progress, type TalkStat, type WordStat } from '../lib/learning';
import { bandOfGrade, gradeOfBand, parseAgeBand } from '../lib/ageBand';
import type { Profile } from '../lib/profile';
import { checkNickname } from '../lib/profile';
import { UNSEEN_MAX } from '../lib/stickers';
import { isGameId, type GameId } from '../lib/game/gameIds';
import { REVIEW_MAX } from '../lib/game/review';
import { BOX_DAILY_MAX, BOX_PENDING_MAX, type TreasureState } from '../lib/treasure';
import { isDayKey } from '../lib/time';
import { isPinRecord, type GateLock, type ParentData } from '../lib/parentPin';
import { STICKER_ID_PATTERN } from '../data/stickerSchema';
import { ALL_COMPANION_ITEMS } from '../data/companion/companionSource';
import { PAL_SLOTS, palOutfitKey, type PalOutfitKey } from '../data/companion/companionSchema';
import { DECOR_ID_PATTERN, WEAR_SLOTS, type WearSlot } from '../data/decorSchema';
import { SEASON_ID_PATTERN } from '../data/seasonSchema';
import { ROOM_SPOTS, type RoomState } from '../lib/decorEdit';
import { GRID_CAP, GRID_VERSION, isValidCell, type GridCell, type RoomGrid, type Zone } from '../lib/roomGrid';
import { SEASON_DAYS_MAX, type SeasonCount } from '../lib/season';

export const PROFILE_KEY = 'hanpan:v1:profile';
export const PROFILE_VERSION = 3;
/** Copy of a corrupt value (inspection only, one per key). */
export const backupKey = (key: string) => `hanpan:backup:${key}`;
/**
 * Copy of a migrated old-version value. A key of its own, so a later corrupt copy can never overwrite it and it is
 * never overwritten once present (T108). Deleted when the child answers the grade question (see AppStore.saveProfile).
 */
export const migrationBackupKey = (key: string) => `hanpan:backup:migrated:${key}`;
/** The migration backup is built from validated fields only; this is a hard upper bound on its size (characters). */
export const MIGRATION_BACKUP_MAX_CHARS = 512;
/** Longest accepted `createdAt` (an ISO timestamp is 24 characters). */
export const CREATED_AT_MAX_CHARS = 40;

export interface ProfileData {
  readonly v: typeof PROFILE_VERSION;
  readonly profile: Profile;
}

/**
 * `migrated`: the stored value was an older version and has been converted in memory.
 * `backup`: what to keep of the old value (validated fields only, size-capped), or null (not migrated / too big).
 */
export type ParsedProfile = ProfileData & { readonly migrated: boolean; readonly backup: string | null };

export type ParseFailure = 'missing' | 'corrupt' | 'newer_version';
export type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly reason: ParseFailure };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function parseProfileFields(raw: unknown): Profile | null {
  if (!isRecord(raw)) return null;
  const { id, nickname, ageBand: storedBand, grade, createdAt, confirmGrade } = raw;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null;
  if (typeof nickname !== 'string') return null;
  const check = checkNickname(nickname);
  if (!check.ok || check.value !== nickname) return null;
  if (typeof createdAt !== 'string' || createdAt.length > CREATED_AT_MAX_CHARS || Number.isNaN(Date.parse(createdAt))) return null;
  if (confirmGrade !== undefined && confirmGrade !== true) return null;
  // The band is the only stored truth; `grade` is derived. A damaged band falls back to elementary (a stray old grade
  // is used if valid, otherwise the default grade), never to a higher band.
  const ageBand = parseAgeBand(storedBand, grade);
  return { id, nickname, grade: gradeOfBand(ageBand), ageBand, createdAt, ...(confirmGrade === true ? { confirmGrade } : {}) };
}

/**
 * Shared envelope check: JSON object with an integer `v` >= 1. Returns the object, or the failure reason.
 * Migrations (migrate<N>to<N+1>) go here when a version is bumped.
 */
function readEnvelope(raw: string | null, version: number): ParseResult<Record<string, unknown>> {
  if (raw === null) return { ok: false, reason: 'missing' };
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { ok: false, reason: 'corrupt' };
  }
  if (!isRecord(json)) return { ok: false, reason: 'corrupt' };
  const { v } = json;
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 1) return { ok: false, reason: 'corrupt' };
  if (v > version) return { ok: false, reason: 'newer_version' };
  return { ok: true, value: json };
}

/** v1 -> v2: the band becomes a grade (unknown values become DEFAULT_GRADE) and the child is asked once. */
export function migrate1to2(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  return { ...raw, grade: gradeFromLegacyBand(raw.grade), confirmGrade: true };
}

/** v2 -> v3: the stored grade becomes `elem-<grade>` and is no longer stored itself (everyone so far is elementary). */
export function migrate2to3(raw: unknown): unknown {
  if (!isRecord(raw)) return raw;
  if (!isGrade(raw.grade)) return null; // a damaged v2 record stays corrupt (unchanged behaviour)
  const { grade, ...rest } = raw;
  return { ...rest, ageBand: bandOfGrade(grade) };
}

/**
 * The migration backup of an old (v1) profile: only the four validated fields, never the raw string, so extra or
 * oversized fields in a damaged or tampered value cannot be copied into a second key. null when it would exceed the cap.
 */
export function buildMigrationBackup(old: unknown, profile: Profile, fromVersion: 1 | 2 = 1): string | null {
  if (fromVersion === 2) {
    const text = JSON.stringify({
      v: 2,
      profile: { id: profile.id, nickname: profile.nickname, grade: isRecord(old) && isGrade(old.grade) ? old.grade : null, createdAt: profile.createdAt },
    });
    return text.length <= MIGRATION_BACKUP_MAX_CHARS ? text : null;
  }
  const band = isRecord(old) && typeof old.grade === 'string' && ['1-2', '3-4', '5-6'].includes(old.grade) ? old.grade : null;
  const text = JSON.stringify({
    v: 1,
    profile: { id: profile.id, nickname: profile.nickname, grade: band, createdAt: profile.createdAt },
  });
  return text.length <= MIGRATION_BACKUP_MAX_CHARS ? text : null;
}

/** Reads the raw string stored under PROFILE_KEY (null when the key is absent). Never throws. */
export function parseProfile(raw: string | null): ParseResult<ParsedProfile> {
  const envelope = readEnvelope(raw, PROFILE_VERSION);
  if (!envelope.ok) return envelope;
  const json = envelope.value;
  const from = json.v as number;
  const migrated = from < PROFILE_VERSION;
  let fields: unknown = json.profile;
  if (from === 1) fields = migrate1to2(fields);
  if (migrated) fields = migrate2to3(fields);
  const profile = parseProfileFields(fields);
  if (!profile) return { ok: false, reason: 'corrupt' };
  const backup = !migrated ? null : from === 1 ? buildMigrationBackup(json.profile, profile, 1) : buildMigrationBackup(json.profile, profile, 2);
  return { ok: true, value: { v: PROFILE_VERSION, profile, migrated, backup } };
}

export function serializeProfile(profile: Profile): string {
  // `grade` is derived and never written (ADR 0019 1절); only these keys are stored.
  const { id, nickname, ageBand, createdAt, confirmGrade } = profile;
  return JSON.stringify({ v: PROFILE_VERSION, profile: { id, nickname, ageBand, createdAt, ...(confirmGrade === true ? { confirmGrade } : {}) } });
}

/* ---------- progress: hanpan:v1:progress:<profileId> ---------- */

export const PROGRESS_VERSION = 1;
export const progressKey = (profileId: string) => `hanpan:v1:progress:${profileId}`;

const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** Keys inside words/days: bounded strings (ids and day keys are short). */
const isShortKey = (k: string) => k.length >= 1 && k.length <= 64;

/** Every value must pass; one bad entry makes the whole record corrupt (same rule as the profile). */
function parseMap<T>(raw: unknown, keyOk: (k: string) => boolean, parse: (v: unknown) => T | null): Record<string, T> | null {
  if (!isRecord(raw)) return null;
  const entries: [string, T][] = [];
  for (const [key, value] of Object.entries(raw)) {
    const parsed = keyOk(key) ? parse(value) : null;
    if (parsed === null) return null;
    entries.push([key, parsed]);
  }
  // fromEntries defines own properties, so a "__proto__" key cannot change the prototype.
  return Object.fromEntries(entries);
}

function parseWordStat(raw: unknown): WordStat | null {
  if (!isRecord(raw)) return null;
  const { c, w, last, first } = raw;
  if (!isCount(c) || !isCount(w) || !isDayKey(last)) return null;
  // `first` is optional (ADR 0015 2절): a wrong value drops only this field, never the whole record.
  return isDayKey(first) ? { c, w, last, first } : { c, w, last };
}

function parseTalkStat(raw: unknown): TalkStat | null {
  if (!isRecord(raw)) return null;
  const { best, last } = raw;
  return isCount(best) && best >= 1 && best <= 3 && isDayKey(last) ? { best, last } : null;
}

function parseDayStat(raw: unknown): DayStat | null {
  if (!isRecord(raw)) return null;
  const { plays, stars, correct, total, g } = raw;
  if (!isCount(plays) || !isCount(stars) || !isCount(correct) || !isCount(total) || correct > total) return null;
  const games = parseGameStats(g, plays);
  return games === undefined ? { plays, stars, correct, total } : { plays, stars, correct, total, g: games };
}

/** `g` (ADR 0015 2절): game id keys, counts, c <= t, p <= the day's plays. Anything else drops only `g`. */
function parseGameStats(raw: unknown, plays: number): DayStat['g'] | undefined {
  if (!isRecord(raw)) return undefined;
  const entries: [GameId, GameDayStat][] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!isGameId(key) || !isRecord(value)) return undefined;
    const { p, c, t } = value;
    if (!isCount(p) || !isCount(c) || !isCount(t) || c > t || p > plays) return undefined;
    entries.push([key, { p, c, t }]);
  }
  return entries.length === 0 ? undefined : Object.fromEntries(entries);
}

const isStickerId = (k: string) => STICKER_ID_PATTERN.test(k);

/** `unseen`: array of sticker ids, at most UNSEEN_MAX, no duplicates; null when the shape is wrong. */
function parseUnseen(raw: unknown): string[] | null {
  if (!Array.isArray(raw) || raw.length > UNSEEN_MAX) return null;
  const ids: string[] = [];
  for (const id of raw as unknown[]) {
    if (typeof id !== 'string' || !isStickerId(id) || ids.includes(id)) return null;
    ids.push(id);
  }
  return ids;
}

/** `treasure` (ADR 0013 4절): a wrong shape drops only this field; counts above the limits are cut down to them. */
export function parseTreasure(raw: unknown): TreasureState | undefined {
  if (!isRecord(raw)) return undefined;
  const { day, boxes, pending } = raw;
  if (!isDayKey(day) || !isCount(boxes) || !isCount(pending)) return undefined;
  return { day, boxes: Math.min(boxes, BOX_DAILY_MAX), pending: Math.min(pending, BOX_PENDING_MAX) };
}

/**
 * `review` (ADR 0013 4절): not an array drops the field; entries that are not strings or are over 64 chars are skipped, repeats
 * keep their first place, and only the newest REVIEW_MAX stay. Ids the word data does not know are kept (never used).
 */
export function parseReview(raw: unknown): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids: string[] = [];
  for (const id of raw as unknown[]) {
    if (typeof id === 'string' && id.length > 0 && id.length <= 64 && !ids.includes(id)) ids.push(id);
  }
  return ids.slice(-REVIEW_MAX);
}

/* ---------- decor fields (ADR 0014 4절): shape only, a wrong field is dropped, never the whole record ---------- */

/** Most owned items kept (the catalog has 46 including default). */
export const ITEMS_MAX = 128;
/** Maximum season entries kept in `seasonDays` (ADR 0016 2-1절: 4 seasons/year × 4 years). */
export const SEASON_DAYS_ENTRY_MAX = 16;
const isDecorId = (v: unknown): v is string => typeof v === 'string' && DECOR_ID_PATTERN.test(v);

/** `items`: bad entries are skipped one by one (box items are never re-granted, so keep what is valid). */
export function parseItems(raw: unknown): Record<string, string> | undefined {
  if (!isRecord(raw)) return undefined;
  const entries: [string, string][] = [];
  for (const [id, day] of Object.entries(raw)) {
    if (entries.length >= ITEMS_MAX) break;
    if (isDecorId(id) && isDayKey(day)) entries.push([id, day]);
  }
  return Object.fromEntries(entries);
}

/** `unseenItems`: valid, unique ids that are in `items`; at most UNSEEN_MAX (the last ones). */
export function parseUnseenItems(raw: unknown, items: Record<string, string> | undefined): string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const ids: string[] = [];
  for (const id of raw as unknown[]) {
    if (isDecorId(id) && items !== undefined && Object.hasOwn(items, id) && !ids.includes(id)) ids.push(id);
  }
  return ids.slice(-UNSEEN_MAX);
}

/** `outfit`: only the four slot keys with an id-shaped string. */
export function parseOutfit(raw: unknown): Partial<Record<WearSlot | PalOutfitKey, string>> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Partial<Record<WearSlot | PalOutfitKey, string>> = {};
  for (const slot of WEAR_SLOTS) {
    const id = raw[slot];
    if (isDecorId(id)) out[slot] = id;
  }
  // Companion slots (ADR 0023 2절): only `pal-` ids that the bundled catalog knows, for the matching slot; else that slot is dropped.
  for (const slot of PAL_SLOTS) {
    const key = palOutfitKey(slot);
    const id = raw[key];
    if (typeof id === 'string' && ALL_COMPANION_ITEMS.some((d) => d.id === id && d.kind === 'wear' && d.slot === slot)) out[key] = id;
  }
  return out;
}

/** `room`: arrays cut or padded to their length, bad entries become empty spots, a repeated id keeps its first spot. */
export function parseRoom(raw: unknown): RoomState | undefined {
  if (!isRecord(raw)) return undefined;
  const seen = new Set<string>();
  const spots = (value: unknown, length: number): (string | null)[] =>
    Array.from({ length }, (_, i) => {
      const id: unknown = Array.isArray(value) ? (value as unknown[])[i] : undefined;
      if (!isDecorId(id) || seen.has(id)) return null;
      seen.add(id);
      return id;
    });
  return {
    ...(isDecorId(raw.bg) ? { bg: raw.bg } : {}),
    furniture: spots(raw.furniture, ROOM_SPOTS.furniture),
    wall: spots(raw.wall, ROOM_SPOTS.wall),
    floor: spots(raw.floor, ROOM_SPOTS.floor),
  };
}

/**
 * `roomGrid` (ADR 0016 4-3절): drops the whole field if not an object or `v !== 1`.
 * Inside `cells`, bad entries (id pattern, zone, integer bounds, blocked cell, duplicate cell,
 * or zone cap 8/4) are dropped one by one while keeping valid ones. Invalid `bg` is dropped.
 */
export function parseRoomGrid(raw: unknown): RoomGrid | undefined {
  if (!isRecord(raw) || raw.v !== GRID_VERSION) return undefined;
  const cells: [string, GridCell][] = [];
  const used = new Set<string>();
  const counts: Record<Zone, number> = { floor: 0, wall: 0 };
  if (isRecord(raw.cells)) {
    for (const [id, val] of Object.entries(raw.cells)) {
      if (!isDecorId(id) || !isRecord(val)) continue;
      const { zone, col, row } = val;
      if (zone !== 'floor' && zone !== 'wall') continue;
      if (typeof col !== 'number' || typeof row !== 'number' || !Number.isSafeInteger(col) || !Number.isSafeInteger(row)) continue;
      const cell: GridCell = { zone, col, row };
      if (!isValidCell(cell)) continue;
      const key = `${cell.zone}:${cell.col}:${cell.row}`;
      if (used.has(key)) continue;
      if (counts[cell.zone] >= GRID_CAP[cell.zone]) continue;
      used.add(key);
      counts[cell.zone] += 1;
      cells.push([id, cell]);
    }
  }
  return {
    v: GRID_VERSION,
    ...(isDecorId(raw.bg) ? { bg: raw.bg } : {}),
    cells: Object.fromEntries(cells),
  };
}

/**
 * `seasonDays` (ADR 0016 2-1절): corrupt shape, invalid key, out-of-range days (0..999), invalid last day, or >16 entries
 * drops only this field (returns undefined), never the whole progress record.
 */
export function parseSeasonDays(raw: unknown): Record<string, SeasonCount> | undefined {
  if (!isRecord(raw)) return undefined;
  const rawEntries = Object.entries(raw);
  if (rawEntries.length > SEASON_DAYS_ENTRY_MAX) return undefined;
  const entries: [string, SeasonCount][] = [];
  for (const [seasonId, val] of rawEntries) {
    if (!SEASON_ID_PATTERN.test(seasonId) || !isRecord(val)) return undefined;
    const { days, last } = val;
    if (!isCount(days) || days > SEASON_DAYS_MAX || !isDayKey(last)) return undefined;
    entries.push([seasonId, { days, last }]);
  }
  return Object.fromEntries(entries);
}

/**
 * `courseDone` (ADR 0021 5절): not an object drops only this field. Course ids keep the first 8 valid ones, units the first 40 per
 * course; keys that fail the id pattern and values that are not an integer 1..3 are skipped one by one. Unknown ids are kept.
 */
export function parseCourseDone(raw: unknown): CourseDone | undefined {
  if (!isRecord(raw)) return undefined;
  const courses: [string, Record<string, 1 | 2 | 3>][] = [];
  for (const [courseId, units] of Object.entries(raw)) {
    if (!COURSE_ID_PATTERN.test(courseId) || !isRecord(units)) continue;
    const kept: [string, 1 | 2 | 3][] = [];
    for (const [unitId, stars] of Object.entries(units)) {
      if (kept.length >= COURSE_DONE_UNITS_MAX) break;
      if (COURSE_ID_PATTERN.test(unitId) && (stars === 1 || stars === 2 || stars === 3)) kept.push([unitId, stars]);
    }
    if (kept.length === 0) continue;
    if (courses.length >= COURSE_DONE_COURSES_MAX) break;
    courses.push([courseId, Object.fromEntries(kept)]);
  }
  return courses.length === 0 ? undefined : Object.fromEntries(courses);
}

/**
 * `courseReview`: not an array drops only this field. Ids that are not strings, fail UNIT_ITEM_ID_PATTERN, are longer than
 * COURSE_REVIEW_ID_MAX_LENGTH or repeat are skipped one by one; the newest COURSE_REVIEW_MAX are kept. Empty -> `undefined`.
 */
export function parseCourseReview(raw: unknown): readonly string[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<string>();
  for (const id of raw as unknown[]) {
    if (typeof id === 'string' && id.length <= COURSE_REVIEW_ID_MAX_LENGTH && UNIT_ITEM_ID_PATTERN.test(id)) seen.add(id);
  }
  const ids = [...seen].slice(-COURSE_REVIEW_MAX);
  return ids.length === 0 ? undefined : ids;
}

export function parseProgress(raw: string | null): ParseResult<Progress> {
  const envelope = readEnvelope(raw, PROGRESS_VERSION);
  if (!envelope.ok) return envelope;
  const { stars, attendance, words, days, lastPackId, talks, stickers, unseen, treasure, game, dictMode, review } = envelope.value;
  const { items, unseenItems, outfit, room, roomGrid, seasonDays, courseDone, courseReview } = envelope.value;
  if (lastPackId !== undefined && (typeof lastPackId !== 'string' || !isShortKey(lastPackId))) {
    return { ok: false, reason: 'corrupt' };
  }
  if (!isCount(stars) || !isRecord(attendance)) return { ok: false, reason: 'corrupt' };
  const { lastDay, streak, best } = attendance;
  if ((lastDay !== null && !isDayKey(lastDay)) || !isCount(streak) || !isCount(best) || streak > best) {
    return { ok: false, reason: 'corrupt' };
  }
  const wordMap = parseMap(words, isShortKey, parseWordStat);
  const dayMap = parseMap(days, isDayKey, parseDayStat);
  if (!wordMap || !dayMap) return { ok: false, reason: 'corrupt' };
  const talkMap = talks === undefined ? undefined : parseMap(talks, isShortKey, parseTalkStat);
  if (talkMap === null) return { ok: false, reason: 'corrupt' };
  // T16 (ADR 0009 개정 메모): a wrong shape makes the whole record corrupt; unseen ids without a sticker are dropped.
  const stickerMap = stickers === undefined ? undefined : parseMap(stickers, isStickerId, (v) => (isDayKey(v) ? v : null));
  const unseenList = unseen === undefined ? undefined : parseUnseen(unseen);
  if (stickerMap === null || unseenList === null) return { ok: false, reason: 'corrupt' };
  const unseenOwned = unseenList?.filter((id) => stickerMap !== undefined && Object.hasOwn(stickerMap, id));
  const treasureState = treasure === undefined ? undefined : parseTreasure(treasure);
  const reviewList = parseReview(review);
  const itemMap = parseItems(items);
  const unseenDecor = parseUnseenItems(unseenItems, itemMap);
  const outfitMap = parseOutfit(outfit);
  const roomState = parseRoom(room);
  const roomGridState = parseRoomGrid(roomGrid);
  const seasonDaysMap = parseSeasonDays(seasonDays);
  const courseDoneMap = parseCourseDone(courseDone);
  const courseReviewList = parseCourseReview(courseReview);
  const gameId = typeof game === 'string' && isGameId(game) ? game : undefined;
  const dictModeValue = isDictMode(dictMode) ? dictMode : undefined;
  const value: Progress = {
    stars,
    attendance: { lastDay, streak, best },
    words: wordMap,
    days: dayMap,
    ...(lastPackId === undefined ? {} : { lastPackId }),
    ...(talkMap === undefined ? {} : { talks: talkMap }),
    ...(stickerMap === undefined ? {} : { stickers: stickerMap }),
    ...(unseenOwned === undefined ? {} : { unseen: unseenOwned }),
    ...(treasureState === undefined ? {} : { treasure: treasureState }),
    ...(gameId === undefined ? {} : { game: gameId }),
    ...(dictModeValue === undefined ? {} : { dictMode: dictModeValue }),
    ...(reviewList === undefined ? {} : { review: reviewList }),
    ...(itemMap === undefined ? {} : { items: itemMap }),
    ...(unseenDecor === undefined ? {} : { unseenItems: unseenDecor }),
    ...(outfitMap === undefined ? {} : { outfit: outfitMap }),
    ...(roomState === undefined ? {} : { room: roomState }),
    ...(roomGridState === undefined ? {} : { roomGrid: roomGridState }),
    ...(seasonDaysMap === undefined ? {} : { seasonDays: seasonDaysMap }),
    ...(courseDoneMap === undefined ? {} : { courseDone: courseDoneMap }),
    ...(courseReviewList === undefined ? {} : { courseReview: courseReviewList }),
  };
  return { ok: true, value };
}

export function serializeProgress(progress: Progress): string {
  const { courseDone, courseReview, ...rest } = progress;
  const withCourse = courseDone !== undefined && Object.keys(courseDone).length > 0 ? { ...rest, courseDone } : rest;
  const withReview = courseReview !== undefined && courseReview.length > 0 ? { ...withCourse, courseReview } : withCourse;
  return JSON.stringify({ v: PROGRESS_VERSION, ...withReview });
}

/* ---------- usage (finished plays today): hanpan:v1:usage:<profileId> ---------- */

export const USAGE_VERSION = 1;
/** Per profile (정책 결정 2번), same suffix rule as the progress key. */
export const usageKey = (profileId: string) => `hanpan:v1:usage:${profileId}`;

export function parseUsage(raw: string | null): ParseResult<Usage> {
  const envelope = readEnvelope(raw, USAGE_VERSION);
  if (!envelope.ok) return envelope;
  const { day, plays } = envelope.value;
  if (!isDayKey(day) || !isCount(plays)) return { ok: false, reason: 'corrupt' };
  return { ok: true, value: { day, plays } };
}

export function serializeUsage(usage: Usage): string {
  return JSON.stringify({ v: USAGE_VERSION, day: usage.day, plays: usage.plays });
}

/* ---------- parent corner: hanpan:v1:parent (one per device) ---------- */

export const PARENT_VERSION = 1;
export const PARENT_KEY = 'hanpan:v1:parent';

function parseGateLock(raw: unknown): GateLock | undefined {
  if (!isRecord(raw)) return undefined;
  const { wrong, lockedUntil } = raw;
  if (!isCount(wrong) || wrong > 3) return undefined;
  if (lockedUntil === null) return { wrong, lockedUntil: null };
  return isCount(lockedUntil) ? { wrong, lockedUntil } : undefined;
}

/** A wrong `pin`, `resetAt` or `lock` drops only that field (no password then: the parent makes a new one). */
export function parseParent(raw: string | null): ParseResult<ParentData> {
  const envelope = readEnvelope(raw, PARENT_VERSION);
  if (!envelope.ok) return envelope;
  const { pin, resetAt, lock } = envelope.value;
  const gateLock = parseGateLock(lock);
  return {
    ok: true,
    value: {
      ...(isPinRecord(pin) ? { pin: { salt: pin.salt, hash: pin.hash, iterations: pin.iterations, setOn: pin.setOn } } : {}),
      ...(isCount(resetAt) ? { resetAt } : {}),
      ...(gateLock ? { lock: gateLock } : {}),
    },
  };
}

export function serializeParent(data: ParentData): string {
  return JSON.stringify({ v: PARENT_VERSION, ...data });
}

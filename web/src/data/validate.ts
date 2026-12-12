/**
 * Pure word-data validator (ADR 0008 section 7). No Vite, no React, no file system:
 * the caller passes parsed JSON. Every problem is collected; validation never stops at the first one.
 */
import { isGrade, type Grade } from '../lib/grade';
import {
  CATALOG_SCHEMA_VERSION,
  DIFFICULTIES,
  PACK_ID_PATTERN,
  PACK_SCHEMA_VERSION,
  PARTS_OF_SPEECH,
  gradeOfPackId,
} from './schema';

export type ValidationRule =
  | 'invalid-shape'
  | 'schema-version'
  | 'missing-field'
  | 'unknown-key'
  | 'invalid-type'
  | 'invalid-enum'
  | 'pack-id-format'
  | 'pack-id-grade-mismatch'
  | 'duplicate-pack-id'
  | 'retired-pack-id-reused'
  | 'duplicate-order'
  | 'invalid-order'
  | 'invalid-date'
  | 'invalid-slug'
  | 'invalid-text'
  | 'invalid-emoji'
  | 'pack-file-missing'
  | 'pack-file-orphan'
  | 'pack-id-file-mismatch'
  | 'empty-pack'
  | 'word-id-format'
  | 'duplicate-word-id'
  | 'retired-id-reused'
  | 'invalid-spelling'
  | 'invalid-case'
  | 'duplicate-word-meaning'
  | 'invalid-meaning'
  | 'emoji-required'
  | 'duplicate-emoji'
  | 'example-pair'
  | 'distractor-unknown'
  | 'distractor-self'
  | 'distractor-grade';

export interface ValidationError {
  /** Path relative to web/src/data, e.g. `catalog.json`, `packs/b12-animals.json`. */
  readonly file: string;
  /** Pack or word id the error belongs to (field name appended after `.` when useful), or null. */
  readonly id: string | null;
  readonly rule: ValidationRule;
}

export interface DataSet {
  readonly catalog: unknown;
  /** Parsed pack files keyed by file name without `.json` (the file name is the expected packId). */
  readonly packs: Readonly<Record<string, unknown>>;
  /** Parsed data/retired.json, if the file exists. */
  readonly retired?: unknown;
}

export { PACK_ID_PATTERN };
export const WORD_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const SPELLING_PATTERN = /^[A-Za-z]+([ '-][A-Za-z]+)*$/;
const SLUG_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const RGI_EMOJI = new RegExp('^\\p{RGI_Emoji}$', 'v');
export const MEANING_MAX_LENGTH = 20;

const CATALOG_KEYS = ['schemaVersion', 'packs'] as const;
const PACK_META_REQUIRED = ['id', 'grade', 'topic', 'titleKo', 'titleEn', 'icon', 'order', 'addedAt'] as const;
const PACK_META_KEYS: readonly string[] = [...PACK_META_REQUIRED, 'season'];
const PACK_FILE_KEYS = ['schemaVersion', 'packId', 'words'] as const;
const WORD_REQUIRED = ['id', 'word', 'meaningKo', 'pos', 'difficulty', 'pictureOk', 'dictationOk'] as const;
const WORD_KEYS: readonly string[] = [...WORD_REQUIRED, 'emoji', 'exampleEn', 'exampleKo', 'distractors'];
const POS: readonly string[] = PARTS_OF_SPEECH;
const DIFFICULTY_VALUES: readonly unknown[] = DIFFICULTIES;

type Json = Readonly<Record<string, unknown>>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Non-empty and no leading/trailing whitespace. */
function isCleanText(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.trim() === value;
}

function graphemeCount(text: string): number {
  return [...new Intl.Segmenter('en', { granularity: 'grapheme' }).segment(text)].length;
}

/** Exactly one grapheme and a fully-qualified RGI emoji. */
export function isSingleEmoji(value: unknown): boolean {
  return typeof value === 'string' && graphemeCount(value) === 1 && RGI_EMOJI.test(value);
}

/** Real calendar date in YYYY-MM-DD form. */
export function isIsoDate(value: unknown): boolean {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Korean meaning: 1..20 characters (graphemes), trimmed. */
export function isValidMeaning(value: unknown): boolean {
  return isCleanText(value) && graphemeCount(value) <= MEANING_MAX_LENGTH;
}

class Collector {
  readonly errors: ValidationError[] = [];
  add(file: string, id: string | null, rule: ValidationRule): void {
    this.errors.push({ file, id, rule });
  }
}

function checkKeys(
  out: Collector,
  file: string,
  id: string | null,
  obj: Json,
  required: readonly string[],
  allowed: readonly string[],
): void {
  for (const key of required) {
    if (!(key in obj) || obj[key] === undefined) out.add(file, field(id, key), 'missing-field');
  }
  for (const key of Object.keys(obj)) {
    if (!allowed.includes(key)) out.add(file, field(id, key), 'unknown-key');
  }
}

function field(id: string | null, key: string): string {
  return id === null ? key : `${id}.${key}`;
}

function idOf(obj: Json, fallback: string): string {
  return typeof obj.id === 'string' && obj.id.length > 0 ? obj.id : fallback;
}

interface CatalogEntry {
  readonly id: string;
  readonly grade: Grade | null;
}

function validateCatalogFile(out: Collector, catalog: unknown, retiredPackIds: ReadonlySet<string>): CatalogEntry[] {
  const file = 'catalog.json';
  if (!isObject(catalog)) {
    out.add(file, null, 'invalid-shape');
    return [];
  }
  checkKeys(out, file, null, catalog, CATALOG_KEYS, CATALOG_KEYS);
  if ('schemaVersion' in catalog && catalog.schemaVersion !== CATALOG_SCHEMA_VERSION) out.add(file, null, 'schema-version');
  if (!Array.isArray(catalog.packs)) {
    if ('packs' in catalog) out.add(file, 'packs', 'invalid-type');
    return [];
  }

  const entries: CatalogEntry[] = [];
  const seenIds = new Set<string>();
  const seenOrders = new Set<string>();
  (catalog.packs as readonly unknown[]).forEach((raw, index) => {
    if (!isObject(raw)) {
      out.add(file, `packs[${index}]`, 'invalid-shape');
      return;
    }
    const id = idOf(raw, `packs[${index}]`);
    checkKeys(out, file, id, raw, PACK_META_REQUIRED, PACK_META_KEYS);

    let grade: Grade | null = null;
    if ('grade' in raw) {
      if (isGrade(raw.grade)) grade = raw.grade;
      else out.add(file, field(id, 'grade'), 'invalid-enum');
    }

    if ('id' in raw) {
      if (typeof raw.id !== 'string' || !PACK_ID_PATTERN.test(raw.id)) {
        out.add(file, field(id, 'id'), 'pack-id-format');
      } else if (grade !== null && gradeOfPackId(raw.id) !== grade) {
        out.add(file, id, 'pack-id-grade-mismatch');
      }
      if (typeof raw.id === 'string') {
        if (retiredPackIds.has(raw.id)) out.add(file, id, 'retired-pack-id-reused');
        if (seenIds.has(raw.id)) out.add(file, id, 'duplicate-pack-id');
        seenIds.add(raw.id);
        entries.push({ id: raw.id, grade });
      }
    }

    if ('topic' in raw && !(typeof raw.topic === 'string' && SLUG_PATTERN.test(raw.topic))) {
      out.add(file, field(id, 'topic'), 'invalid-slug');
    }
    if ('season' in raw && !(typeof raw.season === 'string' && SLUG_PATTERN.test(raw.season))) {
      out.add(file, field(id, 'season'), 'invalid-slug');
    }
    for (const key of ['titleKo', 'titleEn'] as const) {
      if (key in raw && !isCleanText(raw[key])) out.add(file, field(id, key), 'invalid-text');
    }
    if ('icon' in raw && !isSingleEmoji(raw.icon)) out.add(file, field(id, 'icon'), 'invalid-emoji');
    if ('addedAt' in raw && !isIsoDate(raw.addedAt)) out.add(file, field(id, 'addedAt'), 'invalid-date');
    if ('order' in raw) {
      if (typeof raw.order !== 'number' || !Number.isInteger(raw.order) || raw.order < 1) {
        out.add(file, field(id, 'order'), 'invalid-order');
      } else if (grade !== null) {
        const key = `${grade}#${raw.order}`;
        if (seenOrders.has(key)) out.add(file, id, 'duplicate-order');
        seenOrders.add(key);
      }
    }
  });
  return entries;
}

interface WordFacts {
  readonly id: string;
  readonly file: string;
  readonly grade: Grade | null;
  readonly distractors: readonly unknown[];
}

function validateWord(
  out: Collector,
  file: string,
  raw: unknown,
  index: number,
  emojisInPack: Set<string>,
): { id: string; spelling: string | null; meaning: string | null; distractors: readonly unknown[] } | null {
  if (!isObject(raw)) {
    out.add(file, `words[${index}]`, 'invalid-shape');
    return null;
  }
  const id = idOf(raw, `words[${index}]`);
  checkKeys(out, file, id, raw, WORD_REQUIRED, WORD_KEYS);

  if ('id' in raw && !(typeof raw.id === 'string' && WORD_ID_PATTERN.test(raw.id))) {
    out.add(file, field(id, 'id'), 'word-id-format');
  }

  let spelling: string | null = null;
  if ('word' in raw) {
    if (typeof raw.word !== 'string' || !SPELLING_PATTERN.test(raw.word)) {
      out.add(file, field(id, 'word'), 'invalid-spelling');
    } else {
      spelling = raw.word;
      // Lowercase; only proper nouns (days, months) start with a capital letter.
      if (/[A-Z]/.test(raw.word.slice(1))) out.add(file, field(id, 'word'), 'invalid-case');
    }
  }

  let meaning: string | null = null;
  if ('meaningKo' in raw) {
    if (isValidMeaning(raw.meaningKo)) meaning = raw.meaningKo as string;
    else out.add(file, field(id, 'meaningKo'), 'invalid-meaning');
  }

  if ('pos' in raw && !(typeof raw.pos === 'string' && POS.includes(raw.pos))) {
    out.add(file, field(id, 'pos'), 'invalid-enum');
  }
  if ('difficulty' in raw && !DIFFICULTY_VALUES.includes(raw.difficulty)) {
    out.add(file, field(id, 'difficulty'), 'invalid-enum');
  }
  for (const key of ['pictureOk', 'dictationOk'] as const) {
    if (key in raw && typeof raw[key] !== 'boolean') out.add(file, field(id, key), 'invalid-type');
  }

  if ('emoji' in raw && !isSingleEmoji(raw.emoji)) out.add(file, field(id, 'emoji'), 'invalid-emoji');
  if (raw.pictureOk === true) {
    if (!('emoji' in raw)) {
      out.add(file, field(id, 'emoji'), 'emoji-required');
    } else if (typeof raw.emoji === 'string' && isSingleEmoji(raw.emoji)) {
      if (emojisInPack.has(raw.emoji)) out.add(file, field(id, 'emoji'), 'duplicate-emoji');
      emojisInPack.add(raw.emoji);
    }
  }

  for (const key of ['exampleEn', 'exampleKo'] as const) {
    if (key in raw && !isCleanText(raw[key])) out.add(file, field(id, key), 'invalid-text');
  }
  if ('exampleEn' in raw !== 'exampleKo' in raw) out.add(file, id, 'example-pair');

  let distractors: readonly unknown[] = [];
  if ('distractors' in raw) {
    if (Array.isArray(raw.distractors)) distractors = raw.distractors as readonly unknown[];
    else out.add(file, field(id, 'distractors'), 'invalid-type');
  }

  return { id: typeof raw.id === 'string' ? raw.id : id, spelling, meaning, distractors };
}

interface Retired {
  readonly ids: Set<string>;
  readonly packIds: Set<string>;
}

function readRetired(out: Collector, retired: unknown): Retired {
  const result: Retired = { ids: new Set<string>(), packIds: new Set<string>() };
  if (retired === undefined) return result;
  const file = 'retired.json';
  if (!isObject(retired) || !Array.isArray(retired.ids)) {
    out.add(file, null, 'invalid-shape');
    return result;
  }
  checkKeys(out, file, null, retired, ['ids'], ['ids', 'packIds']);
  for (const id of retired.ids as readonly unknown[]) {
    if (typeof id === 'string' && WORD_ID_PATTERN.test(id)) result.ids.add(id);
    else out.add(file, typeof id === 'string' ? id : null, 'word-id-format');
  }
  if ('packIds' in retired) {
    if (!Array.isArray(retired.packIds)) {
      out.add(file, 'packIds', 'invalid-type');
    } else {
      for (const id of retired.packIds as readonly unknown[]) {
        // Old ids (b12-/b34-/b56-) are not valid pack ids any more: only the slug shape is checked here.
        if (typeof id === 'string' && WORD_ID_PATTERN.test(id)) result.packIds.add(id);
        else out.add(file, typeof id === 'string' ? id : null, 'pack-id-format');
      }
    }
  }
  return result;
}

/** Validates catalog.json, every packs/*.json and the cross-file rules. Returns every error found ([] = valid). */
export function validateCatalog(data: DataSet): readonly ValidationError[] {
  const out = new Collector();
  const retired = readRetired(out, data.retired);
  const entries = validateCatalogFile(out, data.catalog, retired.packIds);
  const gradeOf = new Map(entries.map((e) => [e.id, e.grade]));

  // catalog <-> files: exactly one file per catalog id, no orphan files.
  for (const entry of entries) {
    if (!Object.hasOwn(data.packs, entry.id)) out.add('catalog.json', entry.id, 'pack-file-missing');
  }

  const words = new Map<string, WordFacts>();
  const spellingMeanings = new Set<string>();

  for (const [name, pack] of Object.entries(data.packs)) {
    const file = `packs/${name}.json`;
    if (!gradeOf.has(name)) out.add(file, name, 'pack-file-orphan');
    if (!isObject(pack)) {
      out.add(file, null, 'invalid-shape');
      continue;
    }
    checkKeys(out, file, null, pack, PACK_FILE_KEYS, PACK_FILE_KEYS);
    if ('schemaVersion' in pack && pack.schemaVersion !== PACK_SCHEMA_VERSION) out.add(file, null, 'schema-version');
    if ('packId' in pack && pack.packId !== name) out.add(file, 'packId', 'pack-id-file-mismatch');
    if (!Array.isArray(pack.words)) {
      if ('words' in pack) out.add(file, 'words', 'invalid-type');
      continue;
    }
    if (pack.words.length === 0) out.add(file, name, 'empty-pack');

    const grade = gradeOf.get(name) ?? null;
    const emojis = new Set<string>();
    (pack.words as readonly unknown[]).forEach((raw, index) => {
      const word = validateWord(out, file, raw, index, emojis);
      if (word === null) return;
      if (words.has(word.id)) out.add(file, word.id, 'duplicate-word-id');
      else words.set(word.id, { id: word.id, file, grade, distractors: word.distractors });
      if (retired.ids.has(word.id)) out.add(file, word.id, 'retired-id-reused');
      if (word.spelling !== null && word.meaning !== null) {
        const key = `${word.spelling}\u0000${word.meaning}`;
        if (spellingMeanings.has(key)) out.add(file, word.id, 'duplicate-word-meaning');
        spellingMeanings.add(key);
      }
    });
  }

  // distractors need every word known first: existing id, not itself, same grade.
  for (const word of words.values()) {
    for (const target of word.distractors) {
      if (typeof target !== 'string') {
        out.add(word.file, field(word.id, 'distractors'), 'invalid-type');
        continue;
      }
      const other = words.get(target);
      if (target === word.id) out.add(word.file, word.id, 'distractor-self');
      else if (other === undefined) out.add(word.file, word.id, 'distractor-unknown');
      else if (other.grade !== word.grade) out.add(word.file, word.id, 'distractor-grade');
    }
  }

  return out.errors;
}

/** Words usable in picture games (listen-and-pick etc.). Below 4, a pack has no picture games (ADR 0008 7). */
export const MIN_PICTURE_WORDS = 4;

export function countPictureWords(pack: unknown): number {
  if (!isObject(pack) || !Array.isArray(pack.words)) return 0;
  return (pack.words as readonly unknown[]).filter((w) => isObject(w) && w.pictureOk === true).length;
}

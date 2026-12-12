/**
 * Pure course-data validator (ADR 0021 2절 and 수용 기준 6). The caller passes parsed JSON; nothing reads files here.
 * Every problem is collected. English accuracy and level fit are a content review, not this check.
 */
import {
  COURSE_BANDS,
  COURSE_ID_PATTERN,
  COURSE_UNITS_MAX,
  COURSE_UNITS_MIN,
  UNIT_ITEM_ID_PATTERN,
  UNIT_SENTENCES_MAX,
  UNIT_SENTENCES_MIN,
  UNIT_WORDS_MAX,
  UNIT_WORDS_MIN,
} from './courseSchema';
import { isSingleEmoji } from './validate';

export type CourseRuleId =
  | 'invalid-shape'
  | 'unknown-key'
  | 'invalid-id'
  | 'invalid-band'
  | 'invalid-text'
  | 'unit-count'
  | 'duplicate-unit-id'
  | 'unit-file-missing'
  | 'unit-file-orphan'
  | 'unit-id-mismatch'
  | 'course-id-mismatch'
  | 'free-mismatch'
  | 'paid-in-public'
  | 'word-count'
  | 'sentence-count'
  | 'duplicate-item-id'
  | 'duplicate-word'
  | 'invalid-emoji'
  | 'invalid-talk-scene'
  | 'invalid-en'
  | 'invalid-ko'
  | 'invalid-example';

export interface CourseError {
  readonly file: string;
  readonly rule: CourseRuleId;
  readonly detail?: string;
}

export interface CourseFiles {
  /** Parsed course.json. */
  readonly course: unknown;
  /** Parsed unit files by unit id (the file name without `.json`). */
  readonly units: Readonly<Record<string, unknown>>;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.trim() === v && v.length >= 1 && v.length <= max;
const EN_PATTERN = /^[A-Za-z0-9 ,.'?!-]+$/;
const ID_BAD = /__proto__|constructor|prototype/;

function keysOk(value: Record<string, unknown>, allowed: readonly string[]): string | null {
  const extra = Object.keys(value).find((k) => !allowed.includes(k));
  return extra ?? null;
}

/** Validates one course folder. `dir` is the course folder name (must equal the course id). */
export function validateCourse(dir: string, files: CourseFiles): readonly CourseError[] {
  const errors: CourseError[] = [];
  const add = (file: string, rule: CourseRuleId, detail?: string) => errors.push({ file, rule, ...(detail === undefined ? {} : { detail }) });
  const courseFile = `${dir}/course.json`;
  const c = files.course;
  if (!isRecord(c)) return [{ file: courseFile, rule: 'invalid-shape' }];
  const extra = keysOk(c, ['id', 'band', 'title', 'units']);
  if (extra !== null) add(courseFile, 'unknown-key', extra);
  if (typeof c.id !== 'string' || !COURSE_ID_PATTERN.test(c.id) || ID_BAD.test(c.id)) add(courseFile, 'invalid-id');
  else if (c.id !== dir) add(courseFile, 'course-id-mismatch', c.id);
  if (!COURSE_BANDS.includes(c.band as never)) add(courseFile, 'invalid-band');
  if (!text(c.title, 30)) add(courseFile, 'invalid-text', 'title');
  if (!Array.isArray(c.units)) {
    add(courseFile, 'invalid-shape', 'units');
    return errors;
  }
  const entries = c.units as unknown[];
  if (entries.length < COURSE_UNITS_MIN || entries.length > COURSE_UNITS_MAX) add(courseFile, 'unit-count', String(entries.length));
  const seen = new Set<string>();
  const indexFree = new Map<string, boolean>();
  for (const entry of entries) {
    if (!isRecord(entry)) {
      add(courseFile, 'invalid-shape', 'unit entry');
      continue;
    }
    if (keysOk(entry, ['id', 'title', 'topic', 'free']) !== null) add(courseFile, 'unknown-key', 'unit entry');
    const id = entry.id;
    if (typeof id !== 'string' || !COURSE_ID_PATTERN.test(id) || ID_BAD.test(id)) {
      add(courseFile, 'invalid-id', 'unit');
      continue;
    }
    if (seen.has(id)) add(courseFile, 'duplicate-unit-id', id);
    seen.add(id);
    if (!text(entry.title, 30) || !text(entry.topic, 40)) add(courseFile, 'invalid-text', id);
    if (typeof entry.free !== 'boolean') add(courseFile, 'invalid-shape', `${id}.free`);
    else indexFree.set(id, entry.free);
  }
  for (const [id, free] of indexFree) {
    const file = files.units[id];
    if (file === undefined) {
      if (free) add(`${dir}/units/${id}.json`, 'unit-file-missing');
      continue;
    }
    if (!free) add(`${dir}/units/${id}.json`, 'paid-in-public');
  }
  for (const id of Object.keys(files.units)) {
    if (!indexFree.has(id)) add(`${dir}/units/${id}.json`, 'unit-file-orphan');
  }
  const wordTexts = new Set<string>();
  for (const [id, unit] of Object.entries(files.units)) {
    if (indexFree.has(id)) validateUnit(`${dir}/units/${id}.json`, dir, id, indexFree.get(id), unit, add, wordTexts);
  }
  return errors;
}

function validateUnit(
  file: string,
  courseId: string,
  unitId: string,
  indexFree: boolean | undefined,
  unit: unknown,
  add: (file: string, rule: CourseRuleId, detail?: string) => void,
  wordTexts: Set<string>,
): void {
  if (!isRecord(unit)) {
    add(file, 'invalid-shape');
    return;
  }
  const extra = keysOk(unit, ['id', 'courseId', 'title', 'topic', 'free', 'talkSceneId', 'words', 'sentences']);
  if (extra !== null) add(file, 'unknown-key', extra);
  if (unit.id !== unitId) add(file, 'unit-id-mismatch');
  if (unit.courseId !== courseId) add(file, 'course-id-mismatch');
  if (unit.free === false) add(file, 'paid-in-public');
  else if (unit.free !== indexFree) add(file, 'free-mismatch');
  if (!text(unit.title, 30) || !text(unit.topic, 40)) add(file, 'invalid-text');
  if (unit.talkSceneId !== undefined && (typeof unit.talkSceneId !== 'string' || !COURSE_ID_PATTERN.test(unit.talkSceneId))) add(file, 'invalid-talk-scene');
  const ids = new Set<string>();
  const checkId = (id: unknown): id is string => {
    if (typeof id !== 'string' || !UNIT_ITEM_ID_PATTERN.test(id) || ID_BAD.test(id)) {
      add(file, 'invalid-id', String(id));
      return false;
    }
    if (ids.has(id)) add(file, 'duplicate-item-id', id);
    ids.add(id);
    return true;
  };
  const words = Array.isArray(unit.words) ? (unit.words as unknown[]) : null;
  if (words === null || words.length < UNIT_WORDS_MIN || words.length > UNIT_WORDS_MAX) add(file, 'word-count', String(words?.length));
  for (const w of words ?? []) {
    if (!isRecord(w)) {
      add(file, 'invalid-shape', 'word');
      continue;
    }
    if (keysOk(w, ['id', 'en', 'ko', 'emoji', 'exampleEn', 'exampleKo']) !== null) add(file, 'unknown-key', 'word');
    checkId(w.id);
    if (!text(w.en, 24) || !EN_PATTERN.test(w.en)) add(file, 'invalid-en', String(w.id));
    else {
      const key = w.en.toLowerCase();
      if (wordTexts.has(`${courseId}:${key}`)) add(file, 'duplicate-word', w.en);
      wordTexts.add(`${courseId}:${key}`);
    }
    if (!text(w.ko, 20)) add(file, 'invalid-ko', String(w.id));
    if (w.emoji !== undefined && !isSingleEmoji(w.emoji)) add(file, 'invalid-emoji', String(w.id));
    if ((w.exampleEn === undefined) !== (w.exampleKo === undefined)) add(file, 'invalid-example', String(w.id));
    else if (w.exampleEn !== undefined && (!text(w.exampleEn, 80) || !EN_PATTERN.test(w.exampleEn) || !text(w.exampleKo, 60))) add(file, 'invalid-example', String(w.id));
  }
  const sentences = Array.isArray(unit.sentences) ? (unit.sentences as unknown[]) : null;
  if (sentences === null || sentences.length < UNIT_SENTENCES_MIN || sentences.length > UNIT_SENTENCES_MAX) add(file, 'sentence-count', String(sentences?.length));
  for (const s of sentences ?? []) {
    if (!isRecord(s)) {
      add(file, 'invalid-shape', 'sentence');
      continue;
    }
    if (keysOk(s, ['id', 'en', 'ko']) !== null) add(file, 'unknown-key', 'sentence');
    checkId(s.id);
    if (!text(s.en, 80) || !EN_PATTERN.test(s.en)) add(file, 'invalid-en', String(s.id));
    if (!text(s.ko, 60)) add(file, 'invalid-ko', String(s.id));
  }
}

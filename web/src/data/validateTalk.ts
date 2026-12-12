/**
 * Pure conversation-data validator (ADR 0010 4절). No Vite, no React, no file system: the caller passes parsed
 * JSON and the word data. Every problem is collected; validation never stops at the first one.
 * English accuracy, overlap with textbooks and grade fit are a content review, not this script.
 */
import { isGrade, type Grade } from '../lib/grade';
import { PRACTICE_RANGE, TALK_RULES, allPaths, answerChoices, pathWordIds, turnChoices } from '../lib/talk/scene';
import { SCENE_ID_PATTERN, TALK_SCHEMA_VERSION, type TalkLine, type TalkSceneBody, type TalkTurn } from './talkSchema';
import { isIsoDate, isSingleEmoji } from './validate';

export type TalkRuleId =
  | 'invalid-shape'
  | 'schema-version'
  | 'missing-field'
  | 'unknown-key'
  | 'invalid-type'
  | 'invalid-enum'
  | 'scene-id-format'
  | 'scene-id-grade-mismatch'
  | 'duplicate-scene-id'
  | 'duplicate-order'
  | 'invalid-order'
  | 'invalid-date'
  | 'invalid-slug'
  | 'invalid-title'
  | 'invalid-emoji'
  | 'scene-file-missing'
  | 'scene-file-orphan'
  | 'scene-id-file-mismatch'
  | 'invalid-id'
  | 'duplicate-turn-id'
  | 'duplicate-choice-id'
  | 'invalid-en'
  | 'en-too-long'
  | 'too-many-words'
  | 'invalid-ko'
  | 'emoji-required'
  | 'start-missing'
  | 'next-missing'
  | 'cycle'
  | 'unreachable-turn'
  | 'too-many-paths'
  | 'wrong-count'
  | 'choice-count'
  | 'duplicate-choice-text'
  | 'path-length'
  | 'too-many-branches'
  | 'word-unknown'
  | 'word-not-in-line'
  | 'word-grade'
  | 'too-few-path-words'
  | 'practice-count'
  | 'practice-turn'
  | 'duplicate-practice'
  | 'unique-words';

export interface TalkValidationError {
  /** Path relative to web/src/data, e.g. `talk/catalog.json`, `talk/scenes/g3-hello.json`. */
  readonly file: string;
  /** Scene, turn, choice or practice id (field appended after `.` when useful), or null. */
  readonly id: string | null;
  readonly rule: TalkRuleId;
}

/** What the validator needs from the word data. */
export interface TalkWordRef {
  readonly id: string;
  readonly word: string;
  readonly grade: Grade;
}

export interface TalkDataSet {
  readonly catalog: unknown;
  /** Parsed scene files keyed by file name without `.json` (the file name is the expected sceneId). */
  readonly scenes: Readonly<Record<string, unknown>>;
}

export const TALK_EN_PATTERN = /^[A-Za-z0-9 ,.'?!-]+$/;
export const TALK_EN_MAX_LENGTH = 60;
export const TALK_KO_MAX_LENGTH = 40;
/** Release target for all 18 scenes (ADR 0010 4절). Reported as a warning until `enforceUniqueWords`. */
export const TALK_MIN_UNIQUE_WORDS = 300;
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const CATALOG_KEYS = ['schemaVersion', 'scenes'];
const META_KEYS = ['id', 'grade', 'topic', 'titleKo', 'titleEn', 'icon', 'order', 'addedAt'];
const SCENE_KEYS = ['schemaVersion', 'sceneId', 'start', 'turns', 'practice'];
const SINGLE_KEYS = ['id', 'kind', 'mongle', 'answer', 'wrong'];
const OPEN_KEYS = ['id', 'kind', 'mongle', 'choices'];
const ANSWER_KEYS = ['id', 'line', 'reply', 'next'];
const WRONG_KEYS = ['id', 'line'];
const LINE_REQUIRED = ['en', 'ko'];
const LINE_KEYS = ['en', 'ko', 'emoji', 'wordIds'];
const PRACTICE_KEYS = ['id', 'turnId'];

type Json = Readonly<Record<string, unknown>>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isClean = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.trim() === v;
const graphemes = (t: string) => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t)].length;
const field = (id: string | null, key: string) => (id === null ? key : `${id}.${key}`);

/** Words in an English line (split on spaces). */
export function lineWordCount(en: string): number {
  return en.split(/\s+/).filter(Boolean).length;
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The spelling appears in the line: case-insensitive, word boundaries, s/es/ed/ing endings allowed. */
export function lineHasWord(en: string, spelling: string): boolean {
  const re = new RegExp(`(^|[^A-Za-z])${escapeRe(spelling)}(s|es|ed|ing)?(?![A-Za-z])`, 'i');
  return re.test(en);
}

class Out {
  readonly errors: TalkValidationError[] = [];
  add(file: string, id: string | null, rule: TalkRuleId): void {
    this.errors.push({ file, id, rule });
  }
}

/** Required keys present, no unknown keys. Returns false when a required key is missing. */
function keys(out: Out, file: string, id: string | null, obj: Json, required: readonly string[], allowed: readonly string[]): boolean {
  let ok = true;
  for (const k of required) {
    if (obj[k] === undefined) {
      out.add(file, field(id, k), 'missing-field');
      ok = false;
    }
  }
  for (const k of Object.keys(obj)) if (!allowed.includes(k)) out.add(file, field(id, k), 'unknown-key');
  return ok;
}

interface LineContext {
  readonly file: string;
  readonly id: string;
  readonly maxWords: number;
  readonly emojiRequired: boolean;
}

/** Checks one TalkLine; returns it typed when its shape is usable. */
function checkLine(out: Out, ctx: LineContext, raw: unknown): TalkLine | null {
  const { file, id } = ctx;
  if (!isObject(raw)) {
    out.add(file, id, 'invalid-shape');
    return null;
  }
  if (!keys(out, file, id, raw, LINE_REQUIRED, LINE_KEYS)) return null;
  let ok = true;
  const { en, ko, emoji, wordIds } = raw;
  if (typeof en !== 'string' || typeof ko !== 'string') {
    out.add(file, id, 'invalid-type');
    return null;
  }
  if (!isClean(en) || !TALK_EN_PATTERN.test(en)) out.add(file, field(id, 'en'), 'invalid-en');
  if (en.length > TALK_EN_MAX_LENGTH) out.add(file, field(id, 'en'), 'en-too-long');
  if (lineWordCount(en) > ctx.maxWords) out.add(file, field(id, 'en'), 'too-many-words');
  if (!isClean(ko) || graphemes(ko) > TALK_KO_MAX_LENGTH) out.add(file, field(id, 'ko'), 'invalid-ko');
  if (emoji !== undefined && !isSingleEmoji(emoji)) out.add(file, field(id, 'emoji'), 'invalid-emoji');
  if (emoji === undefined && ctx.emojiRequired) out.add(file, field(id, 'emoji'), 'emoji-required');
  if (wordIds !== undefined && (!Array.isArray(wordIds) || !wordIds.every((w) => typeof w === 'string'))) {
    out.add(file, field(id, 'wordIds'), 'invalid-type');
    ok = false;
  }
  return ok ? (raw as unknown as TalkLine) : null;
}

/* ---------- catalog ---------- */

interface MetaLite {
  readonly id: string;
  readonly grade: number;
}

function checkCatalog(out: Out, catalog: unknown): MetaLite[] {
  const file = 'talk/catalog.json';
  if (!isObject(catalog)) {
    out.add(file, null, 'invalid-shape');
    return [];
  }
  keys(out, file, null, catalog, CATALOG_KEYS, CATALOG_KEYS);
  if (catalog.schemaVersion !== TALK_SCHEMA_VERSION) out.add(file, null, 'schema-version');
  if (!Array.isArray(catalog.scenes)) {
    out.add(file, 'scenes', 'invalid-type');
    return [];
  }
  const metas: MetaLite[] = [];
  const ids = new Set<string>();
  const orders = new Set<string>();
  for (const raw of catalog.scenes as unknown[]) {
    if (!isObject(raw)) {
      out.add(file, null, 'invalid-shape');
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id : null;
    if (!keys(out, file, id, raw, META_KEYS, META_KEYS) || id === null) continue;
    if (!SCENE_ID_PATTERN.test(id)) out.add(file, id, 'scene-id-format');
    if (ids.has(id)) out.add(file, id, 'duplicate-scene-id');
    ids.add(id);
    const { grade, topic, titleKo, titleEn, icon, order, addedAt } = raw;
    if (!isGrade(grade)) out.add(file, field(id, 'grade'), 'invalid-enum');
    else if (SCENE_ID_PATTERN.test(id) && id[1] !== String(grade)) out.add(file, id, 'scene-id-grade-mismatch');
    if (typeof topic !== 'string' || !SLUG.test(topic)) out.add(file, field(id, 'topic'), 'invalid-slug');
    if (!isClean(titleKo) || graphemes(titleKo) > TALK_KO_MAX_LENGTH) out.add(file, field(id, 'titleKo'), 'invalid-title');
    if (!isClean(titleEn) || !TALK_EN_PATTERN.test(titleEn) || titleEn.length > TALK_EN_MAX_LENGTH) {
      out.add(file, field(id, 'titleEn'), 'invalid-title');
    }
    if (!isSingleEmoji(icon)) out.add(file, field(id, 'icon'), 'invalid-emoji');
    if (typeof order !== 'number' || !Number.isSafeInteger(order) || order < 1) out.add(file, field(id, 'order'), 'invalid-order');
    else {
      const key = `${String(grade)}:${String(order)}`;
      if (orders.has(key)) out.add(file, field(id, 'order'), 'duplicate-order');
      orders.add(key);
    }
    if (!isIsoDate(addedAt)) out.add(file, field(id, 'addedAt'), 'invalid-date');
    if (isGrade(grade)) metas.push({ id, grade });
  }
  return metas;
}

/* ---------- one scene ---------- */

function checkTurnShape(out: Out, file: string, raw: unknown, grade: number): TalkTurn | null {
  if (!isObject(raw)) {
    out.add(file, null, 'invalid-shape');
    return null;
  }
  const id = typeof raw.id === 'string' ? raw.id : null;
  const kind = raw.kind;
  if (kind !== 'single' && kind !== 'open') {
    out.add(file, field(id, 'kind'), 'invalid-enum');
    return null;
  }
  if (!keys(out, file, id, raw, kind === 'single' ? SINGLE_KEYS : OPEN_KEYS, kind === 'single' ? SINGLE_KEYS : OPEN_KEYS)) {
    return null;
  }
  if (id === null) {
    out.add(file, 'id', 'invalid-type');
    return null;
  }
  if (!SLUG.test(id)) out.add(file, id, 'invalid-id');
  const rule = isGrade(grade) ? TALK_RULES[grade] : TALK_RULES[3];
  const lineCtx = (lineId: string, choice: boolean): LineContext => ({
    file,
    id: lineId,
    maxWords: rule.maxLineWords,
    emojiRequired: choice && rule.choiceEmoji,
  });
  let ok = checkLine(out, lineCtx(field(id, 'mongle'), false), raw.mongle) !== null;

  const checkAnswer = (a: unknown): boolean => {
    if (!isObject(a)) {
      out.add(file, id, 'invalid-shape');
      return false;
    }
    const aid = typeof a.id === 'string' ? a.id : null;
    if (!keys(out, file, aid ?? id, a, ANSWER_KEYS, ANSWER_KEYS) || aid === null) return false;
    if (!SLUG.test(aid)) out.add(file, aid, 'invalid-id');
    if (typeof a.next !== 'string') {
      out.add(file, field(aid, 'next'), 'invalid-type');
      return false;
    }
    const line = checkLine(out, lineCtx(field(aid, 'line'), true), a.line);
    const reply = checkLine(out, lineCtx(field(aid, 'reply'), false), a.reply);
    return line !== null && reply !== null;
  };
  const checkWrong = (w: unknown): boolean => {
    if (!isObject(w)) {
      out.add(file, id, 'invalid-shape');
      return false;
    }
    const wid = typeof w.id === 'string' ? w.id : null;
    if (!keys(out, file, wid ?? id, w, WRONG_KEYS, WRONG_KEYS) || wid === null) return false;
    if (!SLUG.test(wid)) out.add(file, wid, 'invalid-id');
    return checkLine(out, lineCtx(field(wid, 'line'), true), w.line) !== null;
  };

  if (kind === 'single') {
    ok = checkAnswer(raw.answer) && ok;
    if (!Array.isArray(raw.wrong)) {
      out.add(file, field(id, 'wrong'), 'invalid-type');
      return null;
    }
    for (const w of raw.wrong as unknown[]) ok = checkWrong(w) && ok;
  } else {
    if (!Array.isArray(raw.choices)) {
      out.add(file, field(id, 'choices'), 'invalid-type');
      return null;
    }
    for (const c of raw.choices as unknown[]) ok = checkAnswer(c) && ok;
  }
  return ok ? (raw as unknown as TalkTurn) : null;
}

function checkPractice(out: Out, file: string, raw: unknown, seenPracticeIds: Set<string>): boolean {
  if (!Array.isArray(raw)) {
    out.add(file, 'practice', 'invalid-type');
    return false;
  }
  let ok = true;
  for (const p of raw as unknown[]) {
    if (!isObject(p)) {
      out.add(file, 'practice', 'invalid-shape');
      ok = false;
      continue;
    }
    const pid = typeof p.id === 'string' ? p.id : null;
    if (!keys(out, file, pid, p, PRACTICE_KEYS, PRACTICE_KEYS) || pid === null || typeof p.turnId !== 'string') {
      ok = false;
      continue;
    }
    if (!SLUG.test(pid)) out.add(file, pid, 'invalid-id');
    if (seenPracticeIds.has(pid)) out.add(file, pid, 'duplicate-practice');
    seenPracticeIds.add(pid);
  }
  return ok;
}

function checkScene(
  out: Out,
  file: string,
  sceneId: string,
  grade: number,
  raw: unknown,
  words: ReadonlyMap<string, TalkWordRef>,
  seenPracticeIds: Set<string>,
): TalkSceneBody | null {
  if (!isObject(raw)) {
    out.add(file, null, 'invalid-shape');
    return null;
  }
  if (!keys(out, file, null, raw, SCENE_KEYS, SCENE_KEYS)) return null;
  if (raw.schemaVersion !== TALK_SCHEMA_VERSION) out.add(file, null, 'schema-version');
  if (raw.sceneId !== sceneId) out.add(file, 'sceneId', 'scene-id-file-mismatch');
  if (typeof raw.start !== 'string') {
    out.add(file, 'start', 'invalid-type');
    return null;
  }
  if (!Array.isArray(raw.turns)) {
    out.add(file, 'turns', 'invalid-type');
    return null;
  }
  let shapeOk = true;
  const turns: TalkTurn[] = [];
  for (const t of raw.turns as unknown[]) {
    const turn = checkTurnShape(out, file, t, grade);
    if (turn) turns.push(turn);
    else shapeOk = false;
  }
  shapeOk = checkPractice(out, file, raw.practice, seenPracticeIds) && shapeOk;
  if (!shapeOk || !isGrade(grade)) return null;

  const body = raw as unknown as TalkSceneBody;
  const rule = TALK_RULES[grade];

  // ids
  const turnIds = new Set<string>();
  const choiceIds = new Set<string>();
  for (const turn of turns) {
    if (turnIds.has(turn.id)) out.add(file, turn.id, 'duplicate-turn-id');
    turnIds.add(turn.id);
    const texts = new Set<string>();
    for (const c of turnChoices(turn)) {
      if (choiceIds.has(c.id) || turnIds.has(c.id)) out.add(file, c.id, 'duplicate-choice-id');
      choiceIds.add(c.id);
      const key = c.line.en.toLowerCase();
      if (texts.has(key)) out.add(file, c.id, 'duplicate-choice-text');
      texts.add(key);
    }
    // turn shape
    // single: wrong choices = the grade's choice count - 1
    if (turn.kind === 'single' && (turn.wrong.length + 1 < rule.choices.min || turn.wrong.length + 1 > rule.choices.max)) {
      out.add(file, turn.id, 'wrong-count');
    }
    if (turn.kind === 'open' && (turn.choices.length < rule.choices.min || turn.choices.length > rule.choices.max)) {
      out.add(file, turn.id, 'choice-count');
    }
  }

  // words in lines
  const checkWords = (line: TalkLine, id: string) => {
    for (const wid of line.wordIds ?? []) {
      const word = words.get(wid);
      if (!word) {
        out.add(file, field(id, wid), 'word-unknown');
        continue;
      }
      if (!lineHasWord(line.en, word.word)) out.add(file, field(id, wid), 'word-not-in-line');
      if (word.grade > grade) out.add(file, field(id, wid), 'word-grade');
    }
  };
  for (const turn of turns) {
    checkWords(turn.mongle, field(turn.id, 'mongle'));
    for (const c of turnChoices(turn)) checkWords(c.line, field(c.id, 'line'));
    for (const a of answerChoices(turn)) checkWords(a.reply, field(a.id, 'reply'));
  }

  // graph
  if (!turnIds.has(body.start)) {
    out.add(file, 'start', 'start-missing');
    return null;
  }
  let graphOk = true;
  for (const turn of turns) {
    for (const a of answerChoices(turn)) {
      if (a.next !== 'end' && !turnIds.has(a.next)) {
        out.add(file, field(a.id, 'next'), 'next-missing');
        graphOk = false;
      }
    }
  }
  if (!graphOk) return null;
  const paths = allPaths(body);
  if (!paths.ok) {
    out.add(file, null, paths.reason === 'cycle' ? 'cycle' : 'too-many-paths');
    return null;
  }
  const visited = new Set(paths.paths.flatMap((p) => p.map((s) => s.turnId)));
  for (const turn of turns) if (!visited.has(turn.id)) out.add(file, turn.id, 'unreachable-turn');

  for (const [i, path] of paths.paths.entries()) {
    if (path.length < rule.pathTurns.min || path.length > rule.pathTurns.max) out.add(file, `path${i + 1}`, 'path-length');
    const seen = pathWordIds(body, path).filter((w) => words.has(w));
    if (seen.length < rule.minPathWords) out.add(file, `path${i + 1}`, 'too-few-path-words');
  }
  const branches = turns.filter((t) => t.kind === 'open' && new Set(t.choices.map((c) => c.next)).size > 1).length;
  if (branches > rule.maxBranches) out.add(file, null, 'too-many-branches');

  // practice
  if (body.practice.length < PRACTICE_RANGE.min || body.practice.length > PRACTICE_RANGE.max) {
    out.add(file, 'practice', 'practice-count');
  }
  const practiceTurns = new Set<string>();
  for (const p of body.practice) {
    if (practiceTurns.has(p.turnId)) out.add(file, p.id, 'duplicate-practice');
    practiceTurns.add(p.turnId);
    if (!paths.paths.every((path) => path.some((s) => s.turnId === p.turnId))) out.add(file, p.id, 'practice-turn');
  }
  return body;
}

export interface TalkValidationResult {
  readonly errors: readonly TalkValidationError[];
  /** Distinct word ids used in all valid scenes. */
  readonly uniqueWords: number;
  /** Below TALK_MIN_UNIQUE_WORDS (an error only when enforced). */
  readonly uniqueWordsShort: boolean;
}

/**
 * Validates talk/catalog.json and every talk/scenes/*.json against the word data.
 * `enforceUniqueWords` turns the 300-word total into an error (on once all 18 scenes are written).
 */
export function validateTalk(
  data: TalkDataSet,
  words: readonly TalkWordRef[],
  options: { enforceUniqueWords?: boolean } = {},
): TalkValidationResult {
  const out = new Out();
  const wordMap = new Map(words.map((w) => [w.id, w]));
  const metas = checkCatalog(out, data.catalog);
  const metaIds = new Set(metas.map((m) => m.id));
  const seenPractice = new Set<string>();
  const used = new Set<string>();
  for (const meta of metas) {
    const file = `talk/scenes/${meta.id}.json`;
    const raw = data.scenes[meta.id];
    if (raw === undefined) {
      out.add(file, meta.id, 'scene-file-missing');
      continue;
    }
    const body = checkScene(out, file, meta.id, meta.grade, raw, wordMap, seenPractice);
    if (!body) continue;
    for (const t of body.turns) {
      for (const line of [t.mongle, ...turnChoices(t).map((c) => c.line), ...answerChoices(t).map((a) => a.reply)]) {
        for (const w of line.wordIds ?? []) if (wordMap.has(w)) used.add(w);
      }
    }
  }
  for (const name of Object.keys(data.scenes)) {
    if (!metaIds.has(name)) out.add(`talk/scenes/${name}.json`, name, 'scene-file-orphan');
  }
  const short = used.size < TALK_MIN_UNIQUE_WORDS;
  if (short && options.enforceUniqueWords) out.add('talk/catalog.json', null, 'unique-words');
  return { errors: out.errors, uniqueWords: used.size, uniqueWordsShort: short };
}

/**
 * Course conversation validator (ADR 0022 3절). Pure: the caller passes parsed JSON. It never touches the
 * elementary validateTalk or its constants. Every problem is collected. English accuracy and the Mongle role
 * content are a human review; this only checks what a machine can.
 */
import { allPaths, answerChoices, turnChoices } from '../lib/talk/scene';
import { BANNED_EN, BANNED_KO } from './talk/course/banned';
import { COURSE_SCENE_ID_PATTERN, MONGLE_ROLES, TALK_SCHEMA_VERSION, type TalkLine, type TalkSceneBody, type TalkTurn } from './talkSchema';

export type CourseTalkRuleId =
  | 'invalid-shape'
  | 'schema-version'
  | 'missing-field'
  | 'unknown-key'
  | 'invalid-type'
  | 'scene-id-format'
  | 'scene-id-course-mismatch'
  | 'duplicate-scene-id'
  | 'scene-count'
  | 'invalid-title'
  | 'invalid-role'
  | 'adult-role'
  | 'scene-file-missing'
  | 'scene-file-orphan'
  | 'scene-id-file-mismatch'
  | 'talk-scene-unlisted'
  | 'invalid-id'
  | 'duplicate-id'
  | 'invalid-en'
  | 'en-too-long'
  | 'too-many-words'
  | 'invalid-ko'
  | 'course-unexpected-wordids'
  | 'turn-count'
  | 'turn-kind'
  | 'wrong-count'
  | 'choice-count'
  | 'wrong-equals-answer'
  | 'duplicate-choice-text'
  | 'start-missing'
  | 'next-missing'
  | 'cycle'
  | 'unreachable-turn'
  | 'too-many-branches'
  | 'path-length'
  | 'last-turn-not-end'
  | 'practice-count'
  | 'practice-turn'
  | 'duplicate-practice'
  | 'banned-word'
  | 'banned-list-empty';

export interface CourseTalkError {
  /** Relative to web/src/data, e.g. `talk/course/scenes/course-mb-u1-classroom.json`. */
  readonly file: string;
  /** Turn, choice, practice or `<id>.<field>`, or null. */
  readonly id: string | null;
  readonly rule: CourseTalkRuleId;
}

/** Course rule values: RULE_56 (ADR 0010 4절) with `wordIds` off. */
export const COURSE_TALK_RULE = {
  scenes: 18,
  turns: 4,
  turnKinds: ['single', 'open', 'single', 'single'],
  wrong: 2,
  openChoices: 3,
  maxLineWords: 14,
  enMaxLength: 60,
  koMaxLength: 40,
  practice: 3,
} as const;

export const COURSE_EN_PATTERN = /^[A-Za-z0-9 ,.'?!-]+$/;
/** Course code in the scene id -> course id. */
export const COURSE_CODES: Readonly<Record<string, string>> = { mb: 'mid-basic', hv: 'high-vocab', ad: 'adult-daily' };
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const INDEX_KEYS = ['id', 'courseId', 'unitId', 'titleKo', 'titleEn', 'mongleRole'];
const SCENE_KEYS = ['schemaVersion', 'sceneId', 'start', 'turns', 'practice'];
const SINGLE_KEYS = ['id', 'kind', 'mongle', 'answer', 'wrong'];
const OPEN_KEYS = ['id', 'kind', 'mongle', 'choices'];
const ANSWER_KEYS = ['id', 'line', 'reply', 'next'];
const WRONG_KEYS = ['id', 'line'];

export interface CourseTalkDataSet {
  readonly index: unknown;
  /** Parsed scene files keyed by file name without `.json`. */
  readonly scenes: Readonly<Record<string, unknown>>;
  /** Every `talkSceneId` found in the course unit files (must all be listed). */
  readonly unitTalkSceneIds?: readonly string[];
}

export interface CourseTalkOptions {
  readonly bannedEn?: readonly string[];
  readonly bannedKo?: readonly string[];
  /** Number of scenes the index must have. */
  readonly expectedScenes?: number;
}

type Json = Readonly<Record<string, unknown>>;
const isObject = (v: unknown): v is Json => typeof v === 'object' && v !== null && !Array.isArray(v);
const isClean = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.trim() === v;
const graphemes = (t: string) => [...new Intl.Segmenter('ko', { granularity: 'grapheme' }).segment(t)].length;
const field = (id: string | null, key: string) => (id === null ? key : `${id}.${key}`);
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Words in an English line. */
export const courseWordCount = (en: string): number => en.split(/\s+/).filter(Boolean).length;

/** A banned English word or phrase appears as whole words (case-insensitive). */
export function hasBannedEn(en: string, list: readonly string[]): boolean {
  return list.some((w) => new RegExp(`(^|[^A-Za-z])${escapeRe(w).replace(/ /g, '\\s+')}(?![A-Za-z])`, 'i').test(en));
}
/** A banned Korean word appears anywhere (substring). */
export const hasBannedKo = (ko: string, list: readonly string[]): boolean => list.some((w) => ko.includes(w));

class Out {
  readonly errors: CourseTalkError[] = [];
  add(file: string, id: string | null, rule: CourseTalkRuleId): void {
    this.errors.push({ file, id, rule });
  }
}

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

interface Ctx {
  readonly out: Out;
  readonly file: string;
  readonly bannedEn: readonly string[];
  readonly bannedKo: readonly string[];
}

function checkLine(ctx: Ctx, id: string, raw: unknown): TalkLine | null {
  const { out, file } = ctx;
  if (!isObject(raw)) {
    out.add(file, id, 'invalid-shape');
    return null;
  }
  if (raw.wordIds !== undefined) out.add(file, field(id, 'wordIds'), 'course-unexpected-wordids');
  for (const k of Object.keys(raw)) if (k !== 'en' && k !== 'ko' && k !== 'wordIds') out.add(file, field(id, k), 'unknown-key');
  const { en, ko } = raw;
  if (typeof en !== 'string' || typeof ko !== 'string') {
    out.add(file, id, 'invalid-type');
    return null;
  }
  if (!isClean(en) || !COURSE_EN_PATTERN.test(en)) out.add(file, field(id, 'en'), 'invalid-en');
  if (en.length > COURSE_TALK_RULE.enMaxLength) out.add(file, field(id, 'en'), 'en-too-long');
  if (courseWordCount(en) > COURSE_TALK_RULE.maxLineWords) out.add(file, field(id, 'en'), 'too-many-words');
  if (!isClean(ko) || graphemes(ko) > COURSE_TALK_RULE.koMaxLength) out.add(file, field(id, 'ko'), 'invalid-ko');
  if (hasBannedEn(en, ctx.bannedEn)) out.add(file, field(id, 'en'), 'banned-word');
  if (hasBannedKo(ko, ctx.bannedKo)) out.add(file, field(id, 'ko'), 'banned-word');
  return raw as unknown as TalkLine;
}

function checkTurn(ctx: Ctx, raw: unknown, ids: Set<string>): TalkTurn | null {
  const { out, file } = ctx;
  if (!isObject(raw)) {
    out.add(file, null, 'invalid-shape');
    return null;
  }
  const id = typeof raw.id === 'string' ? raw.id : null;
  const kind = raw.kind;
  if (kind !== 'single' && kind !== 'open') {
    out.add(file, field(id, 'kind'), 'turn-kind');
    return null;
  }
  const allowed = kind === 'single' ? SINGLE_KEYS : OPEN_KEYS;
  if (!keys(out, file, id, raw, allowed, allowed) || id === null) return null;
  const claim = (cid: unknown): boolean => {
    if (typeof cid !== 'string' || !SLUG.test(cid)) {
      out.add(file, typeof cid === 'string' ? cid : id, 'invalid-id');
      return false;
    }
    if (ids.has(cid)) out.add(file, cid, 'duplicate-id');
    ids.add(cid);
    return true;
  };
  let ok = claim(id);
  ok = checkLine(ctx, field(id, 'mongle'), raw.mongle) !== null && ok;
  const answer = (a: unknown): boolean => {
    if (!isObject(a)) {
      out.add(file, id, 'invalid-shape');
      return false;
    }
    if (!keys(out, file, id, a, ANSWER_KEYS, ANSWER_KEYS)) return false;
    let good = claim(a.id);
    const aid = typeof a.id === 'string' ? a.id : id;
    if (typeof a.next !== 'string') {
      out.add(file, field(aid, 'next'), 'invalid-type');
      return false;
    }
    good = checkLine(ctx, field(aid, 'line'), a.line) !== null && good;
    good = checkLine(ctx, field(aid, 'reply'), a.reply) !== null && good;
    return good;
  };
  if (kind === 'single') {
    ok = answer(raw.answer) && ok;
    if (!Array.isArray(raw.wrong)) {
      out.add(file, field(id, 'wrong'), 'invalid-type');
      return null;
    }
    for (const w of raw.wrong as unknown[]) {
      if (!isObject(w)) {
        out.add(file, id, 'invalid-shape');
        ok = false;
        continue;
      }
      if (!keys(out, file, id, w, WRONG_KEYS, WRONG_KEYS)) {
        ok = false;
        continue;
      }
      ok = claim(w.id) && ok;
      ok = checkLine(ctx, field(typeof w.id === 'string' ? w.id : id, 'line'), w.line) !== null && ok;
    }
  } else {
    if (!Array.isArray(raw.choices)) {
      out.add(file, field(id, 'choices'), 'invalid-type');
      return null;
    }
    for (const c of raw.choices as unknown[]) ok = answer(c) && ok;
  }
  return ok ? (raw as unknown as TalkTurn) : null;
}

function checkScene(ctx: Ctx, sceneId: string, raw: unknown, practiceSeen: Set<string>): void {
  const { out, file } = ctx;
  if (!isObject(raw)) {
    out.add(file, null, 'invalid-shape');
    return;
  }
  if (!keys(out, file, null, raw, SCENE_KEYS, SCENE_KEYS)) return;
  if (raw.schemaVersion !== TALK_SCHEMA_VERSION) out.add(file, null, 'schema-version');
  if (raw.sceneId !== sceneId) out.add(file, 'sceneId', 'scene-id-file-mismatch');
  if (typeof raw.start !== 'string' || !Array.isArray(raw.turns) || !Array.isArray(raw.practice)) {
    out.add(file, null, 'invalid-type');
    return;
  }
  const rawTurns = raw.turns as unknown[];
  if (rawTurns.length !== COURSE_TALK_RULE.turns) out.add(file, 'turns', 'turn-count');
  const ids = new Set<string>();
  const turns: TalkTurn[] = [];
  let shapeOk = true;
  for (const t of rawTurns) {
    const turn = checkTurn(ctx, t, ids);
    if (turn) turns.push(turn);
    else shapeOk = false;
  }
  for (const p of raw.practice as unknown[]) {
    if (!isObject(p) || !keys(out, file, null, p, ['id', 'turnId'], ['id', 'turnId']) || typeof p.id !== 'string' || typeof p.turnId !== 'string') {
      shapeOk = false;
      continue;
    }
    if (!SLUG.test(p.id)) out.add(file, p.id, 'invalid-id');
    if (practiceSeen.has(p.id)) out.add(file, p.id, 'duplicate-practice');
    practiceSeen.add(p.id);
  }
  if ((raw.practice as unknown[]).length !== COURSE_TALK_RULE.practice) out.add(file, 'practice', 'practice-count');
  if (!shapeOk) return;

  const body = raw as unknown as TalkSceneBody;
  turns.forEach((turn, i) => {
    if (turn.kind !== COURSE_TALK_RULE.turnKinds[i]) out.add(file, turn.id, 'turn-kind');
    if (turn.kind === 'single' && turn.wrong.length !== COURSE_TALK_RULE.wrong) out.add(file, turn.id, 'wrong-count');
    if (turn.kind === 'open' && turn.choices.length !== COURSE_TALK_RULE.openChoices) out.add(file, turn.id, 'choice-count');
    const texts = new Set<string>();
    for (const c of turnChoices(turn)) {
      const key = c.line.en.toLowerCase();
      if (texts.has(key)) out.add(file, c.id, 'duplicate-choice-text');
      texts.add(key);
    }
    if (turn.kind === 'single') {
      for (const w of turn.wrong) if (w.line.en === turn.answer.line.en) out.add(file, w.id, 'wrong-equals-answer');
    }
  });
  const turnIds = new Set(turns.map((t) => t.id));
  if (!turnIds.has(body.start)) {
    out.add(file, 'start', 'start-missing');
    return;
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
  if (!graphOk) return;
  const paths = allPaths(body);
  if (!paths.ok) {
    out.add(file, null, paths.reason === 'cycle' ? 'cycle' : 'too-many-branches');
    return;
  }
  if (turns.some((t) => t.kind === 'open' && new Set(t.choices.map((c) => c.next)).size > 1)) out.add(file, null, 'too-many-branches');
  const visited = new Set(paths.paths.flatMap((p) => p.map((s) => s.turnId)));
  for (const turn of turns) if (!visited.has(turn.id)) out.add(file, turn.id, 'unreachable-turn');
  for (const [i, path] of paths.paths.entries()) {
    if (path.length !== COURSE_TALK_RULE.turns) out.add(file, `path${String(i + 1)}`, 'path-length');
  }
  const last = turns[turns.length - 1];
  if (last && answerChoices(last).some((a) => a.next !== 'end')) out.add(file, last.id, 'last-turn-not-end');
  const practiceTurns = new Set<string>();
  for (const p of body.practice) {
    if (practiceTurns.has(p.turnId)) out.add(file, p.id, 'duplicate-practice');
    practiceTurns.add(p.turnId);
    if (!turnIds.has(p.turnId)) out.add(file, p.id, 'practice-turn');
  }
}

function checkIndex(out: Out, index: unknown, expected: number): { id: string }[] {
  const file = 'talk/course/index.json';
  if (!isObject(index)) {
    out.add(file, null, 'invalid-shape');
    return [];
  }
  keys(out, file, null, index, ['schemaVersion', 'scenes'], ['schemaVersion', 'scenes']);
  if (index.schemaVersion !== TALK_SCHEMA_VERSION) out.add(file, null, 'schema-version');
  if (!Array.isArray(index.scenes)) {
    out.add(file, 'scenes', 'invalid-type');
    return [];
  }
  if (index.scenes.length !== expected) out.add(file, 'scenes', 'scene-count');
  const metas: { id: string }[] = [];
  const seen = new Set<string>();
  for (const raw of index.scenes as unknown[]) {
    if (!isObject(raw)) {
      out.add(file, null, 'invalid-shape');
      continue;
    }
    const id = typeof raw.id === 'string' ? raw.id : null;
    if (!keys(out, file, id, raw, INDEX_KEYS, INDEX_KEYS) || id === null) continue;
    if (!COURSE_SCENE_ID_PATTERN.test(id)) out.add(file, id, 'scene-id-format');
    if (seen.has(id)) out.add(file, id, 'duplicate-scene-id');
    seen.add(id);
    const m = /^course-(mb|hv|ad)-(u[1-9][0-9]?)-/.exec(id);
    if (m?.[1] !== undefined && m[2] !== undefined) {
      if (COURSE_CODES[m[1]] !== raw.courseId) out.add(file, id, 'scene-id-course-mismatch');
      else if (typeof raw.unitId !== 'string' || !raw.unitId.startsWith(`${m[1]}-${m[2]}-`)) out.add(file, id, 'scene-id-course-mismatch');
    }
    if (!isClean(raw.titleKo) || graphemes(raw.titleKo) > COURSE_TALK_RULE.koMaxLength) out.add(file, field(id, 'titleKo'), 'invalid-title');
    if (!isClean(raw.titleEn) || !COURSE_EN_PATTERN.test(raw.titleEn) || raw.titleEn.length > COURSE_TALK_RULE.enMaxLength) out.add(file, field(id, 'titleEn'), 'invalid-title');
    const role = raw.mongleRole;
    if (typeof role !== 'string' || !(MONGLE_ROLES as readonly string[]).includes(role)) out.add(file, field(id, 'mongleRole'), 'invalid-role');
    else if (m?.[1] === 'ad' && role !== 'staff' && role !== 'colleague') out.add(file, field(id, 'mongleRole'), 'adult-role');
    metas.push({ id });
  }
  return metas;
}

/** Validates talk/course/index.json, every talk/course/scenes/*.json and the units' talkSceneId links. */
export function validateCourseTalk(data: CourseTalkDataSet, options: CourseTalkOptions = {}): readonly CourseTalkError[] {
  const out = new Out();
  const bannedEn = options.bannedEn ?? BANNED_EN;
  const bannedKo = options.bannedKo ?? BANNED_KO;
  if (bannedEn.length === 0 || bannedKo.length === 0) out.add('talk/course/banned.ts', null, 'banned-list-empty');
  const metas = checkIndex(out, data.index, options.expectedScenes ?? COURSE_TALK_RULE.scenes);
  const listed = new Set(metas.map((m) => m.id));
  const practiceSeen = new Set<string>();
  for (const meta of metas) {
    const file = `talk/course/scenes/${meta.id}.json`;
    const raw = data.scenes[meta.id];
    if (raw === undefined) {
      out.add(file, meta.id, 'scene-file-missing');
      continue;
    }
    checkScene({ out, file, bannedEn, bannedKo }, meta.id, raw, practiceSeen);
  }
  for (const name of Object.keys(data.scenes)) if (!listed.has(name)) out.add(`talk/course/scenes/${name}.json`, name, 'scene-file-orphan');
  for (const id of data.unitTalkSceneIds ?? []) if (!listed.has(id)) out.add('courses', id, 'talk-scene-unlisted');
  return out.errors;
}

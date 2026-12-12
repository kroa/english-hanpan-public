/**
 * Pure sentence-dictation data validator (ADR 0017 14-3). No Vite, no React, no file system: the caller passes parsed JSON
 * and what the checks need from the word, pack, retired and conversation data. Every problem is collected; validation never
 * stops at the first one. English accuracy, textbook overlap and device voices are a content review, not this script.
 * The homophone filter runs here (CI), not at play time (ADR 0017 14-6).
 */
import { GRADES, isGrade, type Grade } from '../lib/grade';
import {
  COMMA_ALLOWED,
  CONTRACTION_ALLOWED,
  DICTATION_SCHEMA_VERSION,
  FREE_PACK_EXTRA_SENTENCES,
  LEXICON_SCHEMA_VERSION,
  MIN_SENTENCES_PER_GRADE,
  SENTENCES_PER_ROUND,
  SENTENCE_ENDS,
  SENTENCE_ID_PATTERN,
  SENTENCE_WORD_PATTERN,
  SENTENCE_WORD_RANGE,
  SPELL_LENGTH,
  SPELL_WORD_PATTERN,
  TALK_SOURCE_MAX_RATIO,
  TALK_SOURCE_PATTERN,
  lookupForm,
  sentenceText,
} from './dictationSchema';
import { DICTATION_LIMITS } from './dictationLimits';
import { isIsoDate, isSingleEmoji } from './validate';

export type DictationRuleId =
  | 'invalid-shape'
  | 'schema-version'
  | 'file-missing'
  | 'file-grade-mismatch'
  | 'missing-field'
  | 'unknown-key'
  | 'invalid-type'
  | 'id-format'
  | 'id-grade-mismatch'
  | 'duplicate-id'
  | 'word-count'
  | 'word-format'
  | 'contraction'
  | 'comma'
  | 'capital'
  | 'invalid-end'
  | 'invalid-ko'
  | 'ko-length'
  | 'ko-latin'
  | 'letter-count'
  | 'short-sentences'
  | 'avg-words'
  | 'disabled-reason'
  | 'id-gap'
  | 'invalid-emoji'
  | 'invalid-date'
  | 'spell-required'
  | 'spell-forbidden'
  | 'spell-index'
  | 'spell-word'
  | 'spell-length'
  | 'word-blocked'
  | 'word-not-dictation-ok'
  | 'word-unknown'
  | 'pack-unknown'
  | 'word-id-unknown'
  | 'word-id-retired'
  | 'word-id-duplicate'
  | 'invalid-source'
  | 'talk-unknown'
  | 'talk-ratio'
  | 'duplicate-text'
  | 'too-few-sentences'
  | 'free-pack-short'
  | 'lexicon-shape'
  | 'lexicon-conflict'
  | 'lexicon-duplicate';

export interface DictationValidationError {
  /** Path relative to web/src/data, e.g. `dictation/sentences-g3.json`. */
  readonly file: string;
  /** Sentence id (or null for a file-level problem). */
  readonly id: string | null;
  readonly rule: DictationRuleId;
  /** The word, field or count involved, so the content team knows what to fix. */
  readonly detail?: string;
}

/** What the validator needs from one word of the word data. */
export interface DictationWordRef {
  readonly id: string;
  readonly word: string;
  readonly packId: string;
  readonly dictationOk: boolean;
}

export interface DictationRefs {
  readonly words: readonly DictationWordRef[];
  /** Pack id -> its grade. */
  readonly packs: ReadonlyMap<string, Grade>;
  /** retired.json word ids. */
  readonly retiredIds: readonly string[];
  /** Conversation scene id -> its turn ids. */
  readonly talkTurns: ReadonlyMap<string, ReadonlySet<string>>;
  /** Free packs by grade (lib/access FREE_PACK_IDS). */
  readonly freePackIds: Readonly<Record<Grade, readonly string[]>>;
}

export interface DictationDataSet {
  /** Parsed grade files keyed by file name without `.json` (`sentences-g1` ... `sentences-g6`). */
  readonly files: Readonly<Record<string, unknown>>;
  readonly lexicon: unknown;
}

const SENTENCE_KEYS = new Set(['id', 'words', 'end', 'ko', 'emoji', 'spell', 'packId', 'wordIds', 'source', 'addedAt', 'disabled', 'disabledReason']);
const REQUIRED = ['id', 'words', 'end', 'ko', 'emoji', 'source', 'addedAt'] as const;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');

export const fileNameFor = (grade: Grade): string => `sentences-g${String(grade)}`;

interface Lexicon {
  readonly functionWords: ReadonlySet<string>;
  readonly blocked: ReadonlySet<string>;
}

function checkLexicon(raw: unknown, add: (e: Omit<DictationValidationError, 'file'>) => void): Lexicon {
  const empty: Lexicon = { functionWords: new Set(), blocked: new Set() };
  if (!isRecord(raw)) {
    add({ id: null, rule: 'invalid-shape' });
    return empty;
  }
  if (raw.schemaVersion !== LEXICON_SCHEMA_VERSION) add({ id: null, rule: 'schema-version' });
  for (const key of Object.keys(raw)) {
    if (!['schemaVersion', 'functionWords', 'blocked'].includes(key)) add({ id: null, rule: 'unknown-key', detail: key });
  }
  const list = (key: 'functionWords' | 'blocked'): Set<string> => {
    const value = raw[key];
    if (!isStringArray(value)) {
      add({ id: null, rule: 'lexicon-shape', detail: key });
      return new Set();
    }
    const seen = new Set<string>();
    for (const w of value) {
      const lower = w.toLowerCase();
      if (!/^[a-z]+('[a-z]+)?$/.test(lower)) add({ id: null, rule: 'lexicon-shape', detail: `${key}:${w}` });
      if (seen.has(lower)) add({ id: null, rule: 'lexicon-duplicate', detail: `${key}:${w}` });
      seen.add(lower);
    }
    return seen;
  };
  const functionWords = list('functionWords');
  const blocked = list('blocked');
  for (const w of functionWords) if (blocked.has(w)) add({ id: null, rule: 'lexicon-conflict', detail: w });
  return { functionWords, blocked };
}

export interface DictationValidationResult {
  readonly errors: readonly DictationValidationError[];
  /** Valid-looking sentences per grade (for counts in reports). */
  readonly counts: Readonly<Record<Grade, number>>;
}

export function validateDictation(data: DictationDataSet, refs: DictationRefs): DictationValidationResult {
  const errors: DictationValidationError[] = [];
  const lexicon = checkLexicon(data.lexicon, (e) => errors.push({ file: 'dictation/lexicon.json', ...e }));

  const byWord = new Map<string, DictationWordRef[]>();
  for (const w of refs.words) {
    const key = w.word.toLowerCase();
    byWord.set(key, [...(byWord.get(key) ?? []), w]);
  }
  const wordById = new Map(refs.words.map((w) => [w.id, w]));
  const retired = new Set(refs.retiredIds);
  const seenIds = new Set<string>();
  const seenText = new Map<string, string>();
  const counts: Record<Grade, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0, 6: 0 };

  for (const name of Object.keys(data.files)) {
    if (!GRADES.some((g) => fileNameFor(g) === name)) errors.push({ file: `dictation/${name}.json`, id: null, rule: 'invalid-shape', detail: 'file name' });
  }

  for (const grade of GRADES) {
    const name = fileNameFor(grade);
    const file = `dictation/${name}.json`;
    const add = (id: string | null, rule: DictationRuleId, detail?: string) => {
      errors.push(detail === undefined ? { file, id, rule } : { file, id, rule, detail });
    };
    const raw = data.files[name];
    if (raw === undefined) {
      add(null, 'file-missing');
      continue;
    }
    if (!isRecord(raw) || !Array.isArray(raw.sentences)) {
      add(null, 'invalid-shape');
      continue;
    }
    if (raw.schemaVersion !== DICTATION_SCHEMA_VERSION) add(null, 'schema-version');
    if (!isGrade(raw.grade) || raw.grade !== grade) add(null, 'file-grade-mismatch');
    for (const key of Object.keys(raw)) if (!['schemaVersion', 'grade', 'sentences'].includes(key)) add(null, 'unknown-key', key);

    const freePacks = new Set(refs.freePackIds[grade]);
    let talkSources = 0;
    let freeLinked = 0;
    let total = 0;
    let wordSum = 0;
    const wordHist = new Map<number, number>();
    const idNumbers = new Set<number>();
    const limits = DICTATION_LIMITS[grade];

    for (const [i, s] of (raw.sentences as unknown[]).entries()) {
      if (!isRecord(s)) {
        add(`#${String(i)}`, 'invalid-shape');
        continue;
      }
      const id = typeof s.id === 'string' ? s.id : `#${String(i)}`;
      // A disabled sentence only keeps its id and shape; the difficulty, count and duplicate rules look at active ones.
      const active = s.disabled !== true;
      for (const key of REQUIRED) if (!(key in s)) add(id, 'missing-field', key);
      for (const key of Object.keys(s)) if (!SENTENCE_KEYS.has(key)) add(id, 'unknown-key', key);

      // 1. id
      if (typeof s.id === 'string') {
        if (!SENTENCE_ID_PATTERN.test(s.id)) add(id, 'id-format');
        else if (s.id[1] !== String(grade)) add(id, 'id-grade-mismatch');
        if (seenIds.has(s.id)) add(id, 'duplicate-id');
        seenIds.add(s.id);
        if (SENTENCE_ID_PATTERN.test(s.id) && s.id[1] === String(grade)) idNumbers.add(Number(s.id.slice(3)));
      } else if ('id' in s) add(id, 'invalid-type', 'id');

      // 2. words, end, ko, emoji, spell
      const words = isStringArray(s.words) ? s.words : null;
      if (words === null) {
        if ('words' in s) add(id, 'invalid-type', 'words');
      } else {
        const range = SENTENCE_WORD_RANGE[grade];
        if (active && (words.length < range.min || words.length > range.max)) add(id, 'word-count', String(words.length));
        if (active) {
          wordSum += words.length;
          wordHist.set(words.length, (wordHist.get(words.length) ?? 0) + 1);
          const letters = words.join('').replace(/[^A-Za-z]/g, '').length;
          if (letters > limits.maxLetters) add(id, 'letter-count', `${String(letters)}/${String(limits.maxLetters)}`);
        }
        let commas = 0;
        for (const [wi, card] of words.entries()) {
          const hasComma = card.endsWith(',');
          const bare = hasComma ? card.slice(0, -1) : card;
          if (hasComma) {
            commas += 1;
            if (!COMMA_ALLOWED[grade] || wi === words.length - 1) add(id, 'comma', card);
          }
          if (!SENTENCE_WORD_PATTERN.test(bare)) {
            add(id, 'word-format', card);
            continue;
          }
          if (bare.includes("'") && !CONTRACTION_ALLOWED[grade]) add(id, 'contraction', card);
          const lower = lookupForm(card);
          // "I" (and I'm) is always a capital; the first card starts with a capital.
          if ((lower === 'i' || lower.startsWith("i'")) && !bare.startsWith('I')) add(id, 'capital', card);
          if (wi === 0 && !/^[A-Z]/.test(bare)) add(id, 'capital', card);
          // 3. sound filter
          const known = byWord.get(lower);
          if (lexicon.blocked.has(lower)) add(id, 'word-blocked', card);
          else if (known !== undefined) {
            if (known.some((w) => !w.dictationOk)) add(id, 'word-not-dictation-ok', card);
          } else if (!lexicon.functionWords.has(lower)) add(id, 'word-unknown', card);
        }
        if (commas > 1) add(id, 'comma', `${String(commas)} commas`);
      }
      if (!SENTENCE_ENDS.includes(s.end as (typeof SENTENCE_ENDS)[number])) add(id, 'invalid-end');
      if (typeof s.ko !== 'string' || s.ko.trim() === '' || s.ko !== s.ko.trim()) add(id, 'invalid-ko');
      else if (active) {
        const length = s.ko.length; // Hangul syllables are one unit each
        if (length > limits.maxKoLength) add(id, 'ko-length', `${String(length)}/${String(limits.maxKoLength)}`);
        if (/[A-Za-z0-9]/.test(s.ko)) add(id, 'ko-latin');
      }
      if (!isSingleEmoji(s.emoji)) add(id, 'invalid-emoji');
      if (!isIsoDate(s.addedAt)) add(id, 'invalid-date', 'addedAt');

      const spellRule = SPELL_LENGTH[grade];
      if (spellRule === null) {
        if ('spell' in s) add(id, 'spell-forbidden');
      } else if (!('spell' in s)) {
        add(id, 'spell-required');
      } else {
        const spell = s.spell;
        const index = isRecord(spell) && Object.keys(spell).length === 1 ? spell.index : undefined;
        const word = typeof index === 'number' && Number.isInteger(index) && words ? words[index] : undefined;
        if (word === undefined) add(id, 'spell-index');
        else if (!SPELL_WORD_PATTERN.test(word)) add(id, 'spell-word', word);
        else if (word.length < spellRule.min || word.length > spellRule.max) add(id, 'spell-length', word);
      }

      // 4. links
      if ('packId' in s) {
        // A pack of another grade is allowed (ADR 0017 does not restrict it; a grade-1 sentence may use a grade-2 pack word).
        if (typeof s.packId !== 'string' || !refs.packs.has(s.packId)) add(id, 'pack-unknown', String(s.packId));
      }
      let linkedFree = typeof s.packId === 'string' && freePacks.has(s.packId);
      if ('wordIds' in s) {
        if (!isStringArray(s.wordIds) || s.wordIds.length === 0) add(id, 'invalid-type', 'wordIds');
        else {
          if (new Set(s.wordIds).size !== s.wordIds.length) add(id, 'word-id-duplicate');
          for (const wid of s.wordIds) {
            const ref = wordById.get(wid);
            if (retired.has(wid)) add(id, 'word-id-retired', wid);
            else if (ref === undefined) add(id, 'word-id-unknown', wid);
            else if (freePacks.has(ref.packId)) linkedFree = true;
          }
        }
      }
      if (typeof s.source !== 'string') add(id, 'invalid-source');
      else if (s.source !== 'original') {
        const m = TALK_SOURCE_PATTERN.exec(s.source);
        const scene = m?.[1];
        const turn = m?.[2];
        if (scene === undefined || turn === undefined) add(id, 'invalid-source', s.source);
        else {
          if (active) talkSources += 1;
          if (refs.talkTurns.get(scene)?.has(turn) !== true) add(id, 'talk-unknown', s.source);
        }
      }
      if (s.disabled === true && (typeof s.disabledReason !== 'string' || s.disabledReason.trim() === '')) add(id, 'disabled-reason');
      if ('disabled' in s && s.disabled !== true) add(id, 'invalid-type', 'disabled');
      if ('disabledReason' in s && (typeof s.disabledReason !== 'string' || s.disabledReason.trim() === '')) add(id, 'invalid-type', 'disabledReason');

      // 6. same sentence twice (case ignored)
      if (active && words !== null && typeof s.end === 'string') {
        const text = sentenceText({ words, end: s.end as '.' }).toLowerCase();
        const first = seenText.get(text);
        if (first !== undefined) add(id, 'duplicate-text', first);
        else seenText.set(text, id);
      }

      if (active) {
        total += 1;
        counts[grade] += 1;
        if (linkedFree) freeLinked += 1;
      }
    }

    // id numbers run 001.. without a gap (a sentence is disabled, never deleted)
    const top = Math.max(0, ...idNumbers);
    for (let n = 1; n < top; n += 1) if (!idNumbers.has(n)) add(null, 'id-gap', `s${String(grade)}-${String(n).padStart(3, '0')}`);

    // difficulty targets of the active sentences
    if (counts[grade] > 0 && wordSum > limits.maxAvgWords * counts[grade] + 1e-9) add(null, 'avg-words', `${(wordSum / counts[grade]).toFixed(2)}/${String(limits.maxAvgWords)}`);
    if (limits.minShort !== null) {
      const have = wordHist.get(limits.minShort.words) ?? 0;
      if (have < limits.minShort.count) add(null, 'short-sentences', `${String(limits.minShort.words)}words ${String(have)}/${String(limits.minShort.count)}`);
    }

    // 4·5. per-file totals
    if (total > 0 && talkSources / total > TALK_SOURCE_MAX_RATIO) add(null, 'talk-ratio', `${String(talkSources)}/${String(total)}`);
    if (counts[grade] < MIN_SENTENCES_PER_GRADE) add(null, 'too-few-sentences', `${String(counts[grade])}/${String(MIN_SENTENCES_PER_GRADE)}`);
    const freeNeed = SENTENCES_PER_ROUND[grade] + FREE_PACK_EXTRA_SENTENCES;
    if (freeLinked < freeNeed) add(null, 'free-pack-short', `${String(freeLinked)}/${String(freeNeed)}`);
  }

  return { errors, counts };
}

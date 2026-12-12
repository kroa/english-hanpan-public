/**
 * Sentence-dictation data (ADR 0017 14-3): types and rules only. lib/ may import this file; the Vite loader lives in
 * dictationSource.ts and the integrity checks in validateDictation.ts.
 */
import type { Grade } from '../lib/grade';
import { DICTATION_LIMITS } from './dictationLimits';

export const DICTATION_SCHEMA_VERSION = 1;
export const LEXICON_SCHEMA_VERSION = 1;

/** Permanent sentence id: grade + 3 digits (`s1-001`). Never renamed or reused; the review list remembers it. */
export const SENTENCE_ID_PATTERN = /^s[1-6]-\d{3}$/;

/** One card: letters, with one optional contraction part (`I'm`, `It's`). */
export const SENTENCE_WORD_PATTERN = /^[A-Za-z]+('[a-z]+)?$/;

/** The word of the spelling step: plain lowercase letters only. */
export const SPELL_WORD_PATTERN = /^[a-z]+$/;

export const SENTENCE_ENDS = ['.', '?', '!'] as const;
export type SentenceEnd = (typeof SENTENCE_ENDS)[number];

/** `"original"` or `"talk:<sceneId>#<turnId>"` (a conversation line rewritten as one sentence). */
export const TALK_SOURCE_PATTERN = /^talk:([a-z0-9-]+)#([a-z0-9-]+)$/;

export interface Range {
  readonly min: number;
  readonly max: number;
}

/** Words per sentence by grade: the least here, the most in dictationLimits.ts (one table for the limits). */
export const SENTENCE_WORD_RANGE: Readonly<Record<Grade, Range>> = {
  1: { min: 2, max: DICTATION_LIMITS[1].maxWords },
  2: { min: 3, max: DICTATION_LIMITS[2].maxWords },
  3: { min: 3, max: DICTATION_LIMITS[3].maxWords },
  4: { min: 4, max: DICTATION_LIMITS[4].maxWords },
  5: { min: 4, max: DICTATION_LIMITS[5].maxWords },
  6: { min: 5, max: DICTATION_LIMITS[6].maxWords },
};

/** Letters of the spelling-step word (grades 1~4); null = no spelling step (grades 5~6, `spell` must be absent). */
export const SPELL_LENGTH: Readonly<Record<Grade, Range | null>> = {
  1: { min: 3, max: 3 },
  2: { min: 3, max: 4 },
  3: { min: 3, max: 5 },
  4: { min: 4, max: 7 },
  5: null,
  6: null,
};

/** A contraction card (`I'm`) is allowed in grades 1~4 (one card) and 6 (apostrophe key), not in 5. */
export const CONTRACTION_ALLOWED: Readonly<Record<Grade, boolean>> = { 1: true, 2: true, 3: true, 4: true, 5: false, 6: true };

/** Grade 6 only: one word may end with a comma (`"Yes,"`), at most one per sentence. */
export const COMMA_ALLOWED: Readonly<Record<Grade, boolean>> = { 1: false, 2: false, 3: false, 4: false, 5: false, 6: true };

/** Sentences in one round (dictation-game.md 2절, 13-3 정책 결정): grades 1~2 five, 3~6 six. */
export const SENTENCES_PER_ROUND: Readonly<Record<Grade, number>> = { 1: 5, 2: 5, 3: 6, 4: 6, 5: 6, 6: 6 };

/** Each grade file holds at least this many sentences (1차, 13-5). */
export const MIN_SENTENCES_PER_GRADE = 24;

/** The grade's free pack needs a round + this many linked sentences (1~2학년 7, 3~6학년 8). */
export const FREE_PACK_EXTRA_SENTENCES = 2;

/** `talk:` sources may be at most this share of one grade file. */
export const TALK_SOURCE_MAX_RATIO = 0.3;

/** One sentence as stored in `dictation/sentences-g<grade>.json`. */
export interface DictationSentenceJson {
  readonly id: string;
  /** Card text in order (first word capitalised, `I` capitalised). */
  readonly words: readonly string[];
  readonly end: SentenceEnd;
  readonly ko: string;
  readonly emoji: string;
  /** Grades 1~4: the word of the spelling step (index into `words`). */
  readonly spell?: { readonly index: number };
  readonly packId?: string;
  readonly wordIds?: readonly string[];
  readonly source: string;
  readonly addedAt: string;
  /** Left out of rounds (the sentence is never deleted: ids are permanent). */
  readonly disabled?: boolean;
  readonly disabledReason?: string;
}

export interface DictationFileJson {
  readonly schemaVersion: number;
  readonly grade: Grade;
  readonly sentences: readonly DictationSentenceJson[];
}

/** Runtime sentence: the file's grade is attached. */
export type DictationSentence = DictationSentenceJson & { readonly grade: Grade };

export interface LexiconJson {
  readonly schemaVersion: number;
  /** Words allowed without being in the word data (compared in lowercase). */
  readonly functionWords: readonly string[];
  /** Words never allowed in a sentence (homophones and confusing sounds; lowercase). */
  readonly blocked: readonly string[];
}

/** What a sentence sounds like: the words joined by spaces + the end mark. */
export function sentenceText(s: Pick<DictationSentenceJson, 'words' | 'end'>): string {
  return s.words.join(' ') + s.end;
}

/** The lowercase lookup form of a card (word data, lexicon and card comparisons): a trailing comma is dropped. */
export function lookupForm(card: string): string {
  return card.replace(/,$/, '').toLowerCase();
}

/** True for a sentence id (`s3-012`); false for an old word id (`dog`) from the word dictation. */
export function isSentenceId(value: string): boolean {
  return SENTENCE_ID_PATTERN.test(value);
}

export type LoadSentencesResult =
  | { readonly ok: true; readonly sentences: readonly DictationSentence[] }
  | { readonly ok: false; readonly reason: 'not_found' | 'unavailable' };

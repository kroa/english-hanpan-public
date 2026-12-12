/**
 * Word data schema (ADR 0008). Types and enum constants only: lib/ may import this file.
 * File shapes (`*Json`) are what catalog.json and packs/*.json contain; `Word` and `Pack` are the
 * runtime shapes the loader builds by attaching pack meta (grade, topic) to every word.
 */
import type { Grade } from '../lib/grade';

export type { Grade };

/** Supported schemaVersion of catalog.json (2 since ADR 0012: `band` became `grade`). Bump only on rename/removal/meaning change. */
export const CATALOG_SCHEMA_VERSION = 2;
/** Supported schemaVersion of packs/*.json (the word fields did not change in ADR 0012). */
export const PACK_SCHEMA_VERSION = 1;

export const PARTS_OF_SPEECH = [
  'noun',
  'verb',
  'adjective',
  'adverb',
  'pronoun',
  'preposition',
  'conjunction',
  'interjection',
  'number',
  'phrase',
] as const;
export type PartOfSpeech = (typeof PARTS_OF_SPEECH)[number];

/** Relative spelling/pronunciation difficulty inside one grade (not the grade itself). */
export const DIFFICULTIES = [1, 2, 3] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];

/** Pack id format, e.g. `g1-animals` (ADR 0012 section 3). Shared by the validator and lib/route.ts. */
export const PACK_ID_PATTERN = /^g[1-6]-[a-z0-9]+(-[a-z0-9]+)*$/;

/** The grade a pack id starts with (`g3-school` -> 3), or null when the id has no grade prefix. */
export function gradeOfPackId(packId: string): Grade | null {
  const match = /^g([1-6])-/.exec(packId);
  return match === null ? null : (Number(match[1]) as Grade);
}

/** One entry of catalog.json `packs` (the only source of pack meta). */
export interface PackSummary {
  readonly id: string;
  /** 1~6. A pack belongs to exactly one grade; its id starts with `g<grade>-`. */
  readonly grade: Grade;
  readonly topic: string;
  readonly titleKo: string;
  readonly titleEn: string;
  readonly icon: string;
  readonly order: number;
  /** KST date YYYY-MM-DD. */
  readonly addedAt: string;
  readonly season?: string;
}

export interface CatalogJson {
  readonly schemaVersion: number;
  readonly packs: readonly PackSummary[];
}

/** One word as stored in packs/<packId>.json. */
export interface WordJson {
  /** Permanent id (ADR 0008 section 4). Never renamed or reused. */
  readonly id: string;
  readonly word: string;
  readonly meaningKo: string;
  readonly pos: PartOfSpeech;
  readonly difficulty: Difficulty;
  readonly emoji?: string;
  readonly pictureOk: boolean;
  readonly dictationOk: boolean;
  readonly exampleEn?: string;
  readonly exampleKo?: string;
  readonly distractors?: readonly string[];
}

export interface PackJson {
  readonly schemaVersion: number;
  readonly packId: string;
  readonly words: readonly WordJson[];
}

/** data/retired.json: ids removed from packs, kept so they are never reused. */
export interface RetiredJson {
  /** Word ids. */
  readonly ids: readonly string[];
  /** Pack ids (the old b12-/b34-/b56- ids). Never reused. */
  readonly packIds: readonly string[];
}

/** Runtime word: game logic only sees this type. */
export type Word = WordJson & { readonly packId: string; readonly grade: Grade; readonly topic: string };

export interface Pack extends PackSummary {
  readonly words: readonly Word[];
}

export type LoadPackResult =
  | { readonly ok: true; readonly pack: Pack }
  | { readonly ok: false; readonly reason: 'not_found' | 'locked' | 'unavailable' };

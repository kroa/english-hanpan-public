/**
 * Course and unit data shapes (ADR 0019 2절, ADR 0021 2절). Types and constants only: lib/ may import this file.
 * `course.json` carries the whole map index; the unit files carry words and sentences.
 */

/** Shared by the course id, the unit id, the progress parser and the Worker path check (ADR 0021 2절). */
export const COURSE_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,47}$/;
/** Word and sentence ids inside a unit file. */
export const UNIT_ITEM_ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;

export const COURSE_BANDS = ['middle', 'high', 'adult'] as const;
export type CourseBand = (typeof COURSE_BANDS)[number];

export const COURSE_UNITS_MIN = 1;
export const COURSE_UNITS_MAX = 40;
export const UNIT_WORDS_MIN = 8;
export const UNIT_WORDS_MAX = 12;
export const UNIT_SENTENCES_MIN = 4;
export const UNIT_SENTENCES_MAX = 6;
/** Progress parser limits (ADR 0021 5절). */
export const COURSE_DONE_COURSES_MAX = 8;
export const COURSE_DONE_UNITS_MAX = 40;
/** Review word ids kept per profile (the newest ones; word ids only, ADR 0021 5절 optional field). */
export const COURSE_REVIEW_MAX = 40;
/** Longest stored word id. */
export const COURSE_REVIEW_ID_MAX_LENGTH = 48;

export interface UnitIndexEntry {
  readonly id: string;
  readonly title: string;
  readonly topic: string;
  readonly free: boolean;
}

export interface CourseDef {
  readonly id: string;
  readonly band: CourseBand;
  readonly title: string;
  /** Array order = unlock order. */
  readonly units: readonly UnitIndexEntry[];
}

export interface UnitWord {
  readonly id: string;
  readonly en: string;
  readonly ko: string;
  readonly emoji?: string;
  /** Optional example sentence; both fields or neither. */
  readonly exampleEn?: string;
  readonly exampleKo?: string;
}

export interface UnitSentence {
  readonly id: string;
  readonly en: string;
  readonly ko: string;
}

export interface UnitDef {
  readonly id: string;
  readonly courseId: string;
  readonly title: string;
  readonly topic: string;
  readonly free: boolean;
  readonly words: readonly UnitWord[];
  readonly sentences: readonly UnitSentence[];
  /** Optional: a reviewed fixed conversation script. No script, no conversation button. */
  readonly talkSceneId?: string;
}

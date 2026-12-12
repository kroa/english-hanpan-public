/**
 * Conversation (몽글과 상황 대화) data schema (ADR 0010 3절). Types only: lib/ may import this file.
 * Scene text is fixed, reviewed data: nothing a child types or picks is ever put into it.
 */
import type { Grade } from '../lib/grade';

export type { Grade };

/** Supported schemaVersion for talk/catalog.json and talk/scenes/*.json. */
export const TALK_SCHEMA_VERSION = 1;

/** Scene id, e.g. `g3-hello`. Permanent (progress records refer to it). */
export const SCENE_ID_PATTERN = /^g[1-6]-[a-z0-9]+(-[a-z0-9]+)*$/;

/** One line shown on screen and spoken by speechSynthesis. Fixed text only. */
export interface TalkLine {
  /** Spoken with speechSynthesis (ADR 0010 4절 text rules). */
  readonly en: string;
  /** Korean meaning behind the "뜻" button (never shown to 1~2학년). */
  readonly ko: string;
  /** Picture. Required on 1~2학년 choices. */
  readonly emoji?: string;
  readonly wordIds?: readonly string[];
}

/** A choice that moves the talk on (the answer of a single turn, or any choice of an open turn). */
export interface AnswerChoice {
  readonly id: string;
  readonly line: TalkLine;
  /** Mongle's reaction. */
  readonly reply: TalkLine;
  /** Next turn id, or 'end'. Branches only come from here. */
  readonly next: string;
}

/** A wrong choice: no reply, no next turn (the shared "다시 해볼까?" reaction is UI copy). */
export interface WrongChoice {
  readonly id: string;
  readonly line: TalkLine;
}

export interface SingleTurn {
  readonly id: string;
  readonly kind: 'single';
  readonly mongle: TalkLine;
  readonly answer: AnswerChoice;
  readonly wrong: readonly WrongChoice[];
}

/** Every choice is right (favourite things, picking a nickname). */
export interface OpenTurn {
  readonly id: string;
  readonly kind: 'open';
  readonly mongle: TalkLine;
  readonly choices: readonly AnswerChoice[];
}

export type TalkTurn = SingleTurn | OpenTurn;

/** One "따라 말하기" line: replays what the child said (picked or was shown) in that turn. */
export interface TalkPractice {
  /** Permanent id. */
  readonly id: string;
  readonly turnId: string;
}

export interface TalkSceneMeta {
  readonly id: string;
  readonly grade: Grade;
  readonly topic: string;
  readonly titleKo: string;
  readonly titleEn: string;
  /** One emoji. */
  readonly icon: string;
  /** Display order inside the grade, unique. */
  readonly order: number;
  /** KST YYYY-MM-DD. */
  readonly addedAt: string;
}

export interface TalkSceneBody {
  readonly sceneId: string;
  /** First turn id. */
  readonly start: string;
  readonly turns: readonly TalkTurn[];
  /** 1~3 lines = the result screen's "오늘 말해 본 표현". */
  readonly practice: readonly TalkPractice[];
}

/** Built by the loader from catalog meta + scene file. */
export type TalkScene = TalkSceneMeta & TalkSceneBody;

export interface TalkCatalogJson {
  readonly schemaVersion: number;
  readonly scenes: readonly TalkSceneMeta[];
}

export interface TalkSceneJson extends TalkSceneBody {
  readonly schemaVersion: number;
}

export type LoadSceneResult =
  | { readonly ok: true; readonly scene: TalkScene }
  | { readonly ok: false; readonly reason: 'not_found' | 'unavailable' };

/**
 * Per-profile learning record kept on this device (ADR 0009 4절 `hanpan:v1:progress:<profileId>`) and how a
 * finished round changes it. Pure.
 */
import type { PalOutfitKey } from '../data/companion/companionSchema';
import type { WearSlot } from '../data/decorSchema';
import type { RoomState } from './decorEdit';
import type { RoomGrid } from './roomGrid';
import { addStars } from './score';
import type { GameId } from './game/gameIds';
import type { TreasureState } from './treasure';
import type { SeasonCount } from './season';
import { kstDay } from './time';
import type { CourseDone } from './course/unlock';

export interface WordStat {
  /** Times answered right. */
  readonly c: number;
  /** Times missed. */
  readonly w: number;
  /** Last KST day seen. */
  readonly last: string;
  /**
   * First KST day this word was seen (ADR 0015 1절). Optional, no version bump: set only when the word is created;
   * words recorded before it existed have none and never count as "newly learned".
   */
  readonly first?: string;
}

/** One game's share of a day: finished rounds, answers right on the first try, questions. */
export interface GameDayStat {
  readonly p: number;
  readonly c: number;
  readonly t: number;
}

export interface DayStat {
  readonly plays: number;
  readonly stars: number;
  readonly correct: number;
  readonly total: number;
  /** Per game (ADR 0015 1절). Optional: days before it existed have none, and the per-game table only sums days that have it. */
  readonly g?: Readonly<Partial<Record<GameId, GameDayStat>>>;
}

export interface Attendance {
  /** Last KST day attended; null before the first finished round. */
  readonly lastDay: string | null;
  readonly streak: number;
  readonly best: number;
}

export interface Progress {
  readonly stars: number;
  readonly attendance: Attendance;
  /** Keyed by permanent word id (ADR 0008 4절). Unknown ids are ignored by the app. */
  readonly words: Readonly<Record<string, WordStat>>;
  /** Keyed by KST day `YYYY-MM-DD`; at most PROGRESS_KEEP_DAYS recent days are kept. */
  readonly days: Readonly<Record<string, DayStat>>;
  /** Pack of the last finished round ("오늘의 한 판"). Optional field: added without a version bump. */
  readonly lastPackId?: string;
  /**
   * Finished conversations keyed by permanent sceneId (ADR 0010 5절: scene, stars and day only; never the
   * choices picked or whether a line was practised). Optional field: added without a version bump.
   */
  readonly talks?: Readonly<Record<string, TalkStat>>;
  /**
   * Stickers earned: permanent sticker id → KST day `YYYY-MM-DD` (ADR 0009 T16 개정 메모). Optional field: added without a
   * version bump. Ids the catalog does not know are kept but never counted or shown (lib/stickers.ts).
   */
  readonly stickers?: Readonly<Record<string, string>>;
  /** Earned ids not yet looked at in the sticker book (the "새" dot). At most UNSEEN_MAX, no duplicates. */
  readonly unseen?: readonly string[];
  /**
   * Treasure boxes (ADR 0013 4절): today's count and the unopened ones. Optional field, no version bump; a wrong shape drops
   * only this field (it builds up again), never the whole record.
   */
  readonly treasure?: TreasureState;
  /** The game picked with the home chips (ADR 0013 4절); `lastPackId` lives next to it. Optional: a wrong value drops only this field. */
  readonly game?: GameId;
  /**
   * Dictation input (ADR 0018 9절): 'keyboard' = the grades 3~6 keyboard alternative; missing = handwriting (the default). Optional
   * field, no version bump; any other value drops only this field. Grades 1~2 ignore it.
   */
  readonly dictMode?: DictMode;
  /**
   * Dictation review list (ADR 0013 4절): ids of words whose answer was shown, oldest first, at most REVIEW_MAX. Optional field,
   * no version bump; a wrong shape drops only this field. Never holds anything the child typed.
   */
  readonly review?: readonly string[];
  /** Decor items owned: item id → KST day (ADR 0014 4절). The default room is never stored. Unknown ids are kept, never used. */
  readonly items?: Readonly<Record<string, string>>;
  /** Owned items not yet looked at (the "새" dot); separate from sticker `unseen`. */
  readonly unseenItems?: readonly string[];
  /** What Mongle wears per slot. Shape only; use resolveOutfit to see what is really owned. */
  readonly outfit?: Readonly<Partial<Record<WearSlot | PalOutfitKey, string>>>;
  /** The room layout. Shape only; use resolveRoom. */
  readonly room?: RoomState;
  /** Free-grid room layout (ADR 0016 4-1절). Optional, no version bump; coexists with legacy `room`. */
  readonly roomGrid?: RoomGrid;
  /** Season study days (ADR 0016 2-1절): seasonId -> { days, last }. Optional, no version bump; wrong shape drops only this field. */
  readonly seasonDays?: Readonly<Record<string, SeasonCount>>;
  /** Best stars per finished course unit: courseId -> unitId -> 1..3 (ADR 0021 5절). Optional, no version bump; never sent to a server. */
  readonly courseDone?: CourseDone;
  /**
   * Course words answered wrong, newest last, at most COURSE_REVIEW_MAX (ids only, nothing the child typed). Optional field, no
   * version bump (ADR 0021 5절 rule); a wrong shape drops only this field; never sent to a server.
   */
  readonly courseReview?: readonly string[];
}

/** The only stored dictation input choice besides the default (handwriting = no field). */
export type DictMode = 'keyboard';

export function isDictMode(value: unknown): value is DictMode {
  return value === 'keyboard';
}

export interface TalkStat {
  /** Best stars 1..3. */
  readonly best: number;
  /** Last KST day finished. */
  readonly last: string;
}

/** Days of `days` kept (8 weeks for the weekly report). */
export const PROGRESS_KEEP_DAYS = 56;

export function emptyProgress(): Progress {
  return { stars: 0, attendance: { lastDay: null, streak: 0, best: 0 }, words: {}, days: {} };
}

/** What a finished round adds (from lib/game listenOutcome). */
export interface RoundRecord {
  readonly packId: string;
  readonly game: GameId;
  readonly stars: number;
  /** First-try correct answers. */
  readonly correct: number;
  readonly total: number;
  /** Per word: right on the first try or not. */
  readonly words: readonly { readonly wordId: string; readonly firstTry: boolean }[];
}

/** Keeps the most recent `keep` day keys (YYYY-MM-DD sorts as text). */
export function trimDays(days: Readonly<Record<string, DayStat>>, keep = PROGRESS_KEEP_DAYS): Record<string, DayStat> {
  const recent = Object.keys(days).sort().slice(-keep);
  return Object.fromEntries(recent.map((day) => [day, days[day] as DayStat]));
}

/**
 * Adds one finished round: total stars, today's day stat, per-word right/missed counts, last pack.
 * Called once when the result screen opens. Attendance is left to T18.
 */
export function applyRound(progress: Progress, round: RoundRecord, now: Date): Progress {
  const day = kstDay(now);
  const before = progress.days[day] ?? { plays: 0, stars: 0, correct: 0, total: 0 };
  const dayStat: DayStat = {
    plays: before.plays + 1,
    stars: addStars(before.stars, round.stars),
    correct: before.correct + round.correct,
    total: before.total + round.total,
  };
  const beforeGame = before.g?.[round.game] ?? { p: 0, c: 0, t: 0 };
  const dayWithGame: DayStat = {
    ...dayStat,
    g: { ...before.g, [round.game]: { p: beforeGame.p + 1, c: beforeGame.c + round.correct, t: beforeGame.t + round.total } },
  };
  const words: Record<string, WordStat> = { ...progress.words };
  for (const { wordId, firstTry } of round.words) {
    const stat: WordStat = words[wordId] ?? { c: 0, w: 0, last: day, first: day };
    words[wordId] = { ...stat, c: stat.c + (firstTry ? 1 : 0), w: stat.w + (firstTry ? 0 : 1), last: day };
  }
  return {
    ...progress,
    stars: addStars(progress.stars, round.stars),
    words,
    days: trimDays({ ...progress.days, [day]: dayWithGame }),
    lastPackId: round.packId,
  };
}

/** Stars earned on the KST day of `now` (limit screen: "오늘 받은 별"). */
export function starsToday(progress: Progress, now: Date): number {
  return progress.days[kstDay(now)]?.stars ?? 0;
}

/**
 * Adds one finished conversation: total stars and the scene's best stars and day (ADR 0010 5절).
 * Not a "play": the day stat, word stats, daily limit and "오늘의 한 판" pack are untouched (정책 결정).
 */
export function applyTalk(progress: Progress, talk: { readonly sceneId: string; readonly stars: number }, now: Date): Progress {
  const day = kstDay(now);
  const before = progress.talks?.[talk.sceneId];
  const stat: TalkStat = { best: Math.max(before?.best ?? 0, talk.stars), last: day };
  return { ...progress, stars: addStars(progress.stars, talk.stars), talks: { ...progress.talks, [talk.sceneId]: stat } };
}

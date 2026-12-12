/**
 * Everything a finished round changes in the saved record, in one place (ADR 0013 2절). Pure: the screen only saves
 * the result once. Order: applyRound -> applyAttendance -> awardStickers -> ownedAgainSticker -> grantBoxes -> grantDecor (ADR 0014 3절) -> updateReview (dictation only). Usage and screen flags stay in PlayScreen.
 */
import type { DecorDef } from '../data/decorSchema';
import type { SeasonDef } from '../data/seasonSchema';
import type { StickerDef } from '../data/stickerSchema';
import { applyAttendance } from './attendance';
import { grantDecor } from './decor';
import type { GradeBand } from './grade';
import type { RoundOutcome } from './game/round';
import { updateReview } from './game/review';
import { applyRound, type Progress } from './learning';
import type { GameId } from './route';
import { countSeasonDay } from './season';
import { awardStickers, isPackComplete, ownedAgainSticker } from './stickers';
import { grantBoxes, type BoxKind } from './treasure';
import { kstDay } from './time';
import { resultStreak, type ResultStreak } from './streak';

export type { BoxKind };

export interface RoundRewards {
  /** Show the "다 맞았어요!" celebration. */
  readonly perfect: boolean;
  /** New stickers of this round, in catalog order. */
  readonly stickers: readonly StickerDef[];
  /** "이미 모은 스티커" line; always null when `stickers` is not empty. */
  readonly ownedAgain: StickerDef | null;
  /** Boxes this round produced, in opening order (active first). Already saved. */
  readonly boxes: readonly BoxKind[];
  /** The box conditions were met but nothing is left to give: only a Mongle praise. */
  readonly boxPraise: boolean;
  /** Decor items this round unlocked (stars or a finished sticker set), in catalog order. Already saved. */
  readonly items: readonly DecorDef[];
  /** Set when this round was the first one counted today (attendance chip); null otherwise. */
  readonly streak: ResultStreak | null;
}

export interface SettleInput {
  /** Saved record before the round. */
  readonly progress: Progress;
  readonly outcome: RoundOutcome;
  readonly packId: string;
  readonly game: GameId;
  readonly catalog: readonly StickerDef[];
  /** The child's grade band (the star table differs for grades 5~6) and the decor catalog. */
  readonly band: GradeBand;
  readonly decor: readonly DecorDef[];
  readonly seasons: readonly SeasonDef[];
  readonly now: Date;
}

export function settleRound(input: SettleInput): { readonly progress: Progress; readonly rewards: RoundRewards } {
  const { progress: before, outcome, packId, catalog, band, decor, seasons, now } = input;
  const rounded = applyRound(
    before,
    {
      packId,
      game: input.game,
      stars: outcome.stars,
      correct: outcome.correct,
      total: outcome.total,
      // Word results only: a sentence result never changes the word statistics (ADR 0017 14-5).
      words: outcome.results.flatMap((r) => (r.wordId === undefined ? [] : [{ wordId: r.wordId, firstTry: r.firstTry }])),
    },
    now,
  );
  // A finished round (result screen opens) counts today's attendance, once per KST day (명세 streak-stickers 3절).
  const attendance = applyAttendance(rounded.attendance, now);
  const attended = attendance === rounded.attendance ? rounded : { ...rounded, attendance };
  // Season study days (ADR 0016 2-4절): counted once per KST day from season.start, independent of showUntil.
  const seasoned = countSeasonDay(attended, seasons, now);
  // Stickers are judged on the state after this round and today's attendance (ADR 0009 T16).
  const round = { packId, stars: outcome.stars, packComplete: isPackComplete(outcome) };
  const award = awardStickers(seasoned, round, catalog, now);
  const stickers = award.earned.flatMap((id) => catalog.filter((d) => d.id === id));
  const ownedAgain = ownedAgainSticker(award.progress, round, catalog, award.earned);
  const firstFinishToday = (before.days[kstDay(now)]?.plays ?? 0) === 0;
  const box = grantBoxes(award.progress, { firstFinishToday, perfect: outcome.perfect, bestRun: outcome.bestRun }, catalog, decor, now);
  const decorGrant = grantDecor(box.progress, band, decor, now);
  // Dictation only: sentences whose answer was shown join the review list, those answered without a reveal leave it (ADR 0017 14-4).
  const reviewed =
    input.game === 'dictation' ? { ...decorGrant.progress, review: updateReview(decorGrant.progress.review, outcome.results) } : decorGrant.progress;
  return {
    progress: reviewed,
    rewards: {
      perfect: outcome.perfect,
      stickers,
      ownedAgain,
      boxes: box.granted,
      boxPraise: box.praise,
      items: decorGrant.granted,
      streak: resultStreak(before.attendance, attendance),
    },
  };
}

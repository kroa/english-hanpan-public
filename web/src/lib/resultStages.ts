/** The result screen's self-running stages and their lengths (treasure-bonus.md 15-3, result-reward.md 0절). Pure. */
import type { RoundRewards } from './settleRound';
import { PERFECT_MS, PERFECT_REDUCED_MS, STARS_AFTER_PERFECT_MS, STARS_STAGE_MS, stickerRewardDoneMs } from './reward';

export interface ResultStage {
  readonly kind: 'perfect' | 'stars' | 'sticker' | 'owned' | 'items';
  readonly ms: number;
}

/**
 * Stages in order: "다 맞았어요!" -> stars -> new-sticker show. The "이미 모은 스티커" line appears with the stars
 * (it waits for a tap, so it has no running time), then the new-item card (also a tap). The box is not here: it starts only when the child presses "열기".
 */
export function resultStages(
  rewards: Pick<RoundRewards, 'perfect' | 'stickers' | 'ownedAgain'> & { readonly streak?: RoundRewards['streak']; readonly items?: RoundRewards['items'] },
  reducedMotion = false,
): readonly ResultStage[] {
  const stages: ResultStage[] = [];
  if (rewards.perfect) stages.push({ kind: 'perfect', ms: reducedMotion ? PERFECT_REDUCED_MS : PERFECT_MS });
  if (rewards.stickers.length > 0) {
    stages.push({ kind: 'stars', ms: stickerOpenDelayMs(rewards.perfect, rewards.streak != null) });
    stages.push({ kind: 'sticker', ms: stickerRewardDoneMs(rewards.stickers.length) });
  } else if (rewards.ownedAgain) {
    stages.push({ kind: 'owned', ms: 0 });
  }
  // The new-item card waits for a tap (like the box), so it adds no running time to the 4s of self-running stages.
  if ((rewards.items?.length ?? 0) > 0) stages.push({ kind: 'items', ms: 0 });
  return stages;
}

/** Sum of the self-running stages. */
export function stagesTotalMs(stages: readonly ResultStage[]): number {
  return stages.reduce((sum, s) => sum + s.ms, 0);
}

/**
 * How long after the stars start the sticker overlay opens. It waits for the attendance chip (1600ms, sticker-screens.md
 * 2-4) when there is one; after a celebration without a chip the stars have already been shown big, so it is shorter.
 */
export function stickerOpenDelayMs(perfect: boolean, hasStreakChip = false): number {
  return perfect && !hasStreakChip ? STARS_AFTER_PERFECT_MS : STARS_STAGE_MS;
}

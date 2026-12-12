/** Reward popup timing and confetti generation (pure). */

/** Must match --dur-reward in tokens.css. Spec: auto close within 2 seconds. */
export const REWARD_AUTO_CLOSE_MS = 1600;
export const CONFETTI_MAX = 12;
export const CONFETTI_COLORS = ['coral', 'mint', 'sun', 'lavender'] as const;
export type ConfettiColor = (typeof CONFETTI_COLORS)[number];

export interface ConfettiPiece {
  readonly id: number;
  /** Horizontal travel in px. */
  readonly dx: number;
  /** Vertical travel in px (negative = up). */
  readonly dy: number;
  readonly rotate: number;
  readonly delay: number;
  readonly color: ConfettiColor;
}

/**
 * Spread pieces evenly around a circle with a little randomness.
 * `random` is injectable so tests are deterministic.
 */
export function makeConfetti(
  count: number,
  random: () => number = Math.random,
  radius = 140,
  palette: readonly ConfettiColor[] = CONFETTI_COLORS,
  max = CONFETTI_MAX,
): ConfettiPiece[] {
  const colors = palette.length > 0 ? palette : CONFETTI_COLORS;
  const n = Math.max(0, Math.min(max, Math.floor(Number.isFinite(count) ? count : 0)));
  const pieces: ConfettiPiece[] = [];
  for (let i = 0; i < n; i += 1) {
    const angle = (i / n) * Math.PI * 2 + (random() - 0.5) * 0.4;
    const dist = radius * (0.7 + random() * 0.3);
    pieces.push({
      id: i,
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist),
      rotate: Math.round((random() - 0.5) * 540),
      delay: Math.round(random() * 80) / 1000,
      color: colors[i % colors.length] ?? 'coral',
    });
  }
  return pieces;
}

/* ---------- new-sticker overlay (sticker-screens.md 2-2·2-3) ---------- */

/** Gap between stickers popping in when several come at once. */
export const STICKER_STAGGER_MS = 120;
/** The one-sticker show ends here (pop, confetti, name, buttons). */
export const STICKER_REWARD_BASE_MS = 1400;
/** The whole show ends by this, whatever the count (명세 5-2: 1~2초 이내). */
export const STICKER_REWARD_MAX_MS = 2000;
/** At most this many stickers are drawn; the rest is "+N". */
export const STICKER_REWARD_SHOWN = 6;

/** When the overlay's timeline ends for `count` stickers (1 → 1400ms, 3 → 1640ms, never past 2000ms). */
export function stickerRewardDoneMs(count: number): number {
  const extra = Math.max(0, Math.min(count, STICKER_REWARD_SHOWN) - 1) * STICKER_STAGGER_MS;
  return Math.min(STICKER_REWARD_MAX_MS, STICKER_REWARD_BASE_MS + extra);
}

/* ---------- result screen stages (result-reward.md 1절, treasure-bonus.md 15-3) ---------- */

/** "다 맞았어요!" ends by itself here (1400ms show + 200ms fade); a tap ends it at once. */
export const PERFECT_MS = 1600;
/** Reduced motion: fades only, ends sooner. */
export const PERFECT_REDUCED_MS = 1200;
/** The celebration fades out for this long at its end (a tap fades faster). */
export const PERFECT_FADE_MS = 200;
export const PERFECT_TAP_FADE_MS = 120;
/** Stars stage before the sticker overlay opens: the usual 1600ms, shorter after a celebration that already showed a big star. */
export const STARS_STAGE_MS = 1600;
export const STARS_AFTER_PERFECT_MS = 600;
/** Everything that runs by itself (celebration, stars, sticker show) fits in this, box opening not counted. */
export const AUTO_STAGES_MAX_MS = 4000;
/** Box opening: shake, lid, sticker (a tap skips to the end). */
export const BOX_OPEN_MS = 1300;

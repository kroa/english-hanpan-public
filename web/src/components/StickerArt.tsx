import type { StickerDef } from '../data/stickerSchema';
import type { GradeBand } from '../lib/grade';
import { stickerTilt } from '../lib/stickers';
import './StickerArt.css';

export type StickerTint = 'butter' | 'kind';

interface StickerArtProps {
  def: StickerDef;
  band: GradeBand;
  /** false: empty slot (grey silhouette, dashed edge, no lock). */
  owned: boolean;
  /** 'butter' = 도감 (one tint for every sticker), 'kind' = the reward popup may use the condition's tint. */
  tint?: StickerTint;
  className?: string;
}

const KIND_TINT: Readonly<Record<StickerDef['condition']['kind'], string>> = {
  firstRound: 'butter',
  streak: 'blush',
  stars: 'butter',
  perfect: 'butter',
  pack: 'sky',
  treasure: 'butter',
};

/**
 * One sticker (sticker-screens.md 1절): white die-cut edge + tinted plate + emoji, tilted by a fixed per-id angle.
 * 5~6학년 is a rounded-square badge with almost no tilt. Decorative: the parent gives the accessible name.
 * Its width comes from the parent; the edge and emoji scale with it (container query units).
 */
export function StickerArt({ def, band, owned, tint = 'butter', className }: StickerArtProps) {
  const tilt = stickerTilt(def.id, band === '5-6' ? 2 : 6);
  const tone = tint === 'kind' ? KIND_TINT[def.condition.kind] : 'butter';
  const classes = ['sticker-art', band === '5-6' ? 'sticker-art--badge' : '', className ?? ''].filter(Boolean).join(' ');
  return (
    <span className={classes} aria-hidden="true">
      <span
        className="sticker-plate"
        data-owned={owned}
        data-tint={tone}
        style={{ transform: `rotate(${String(owned ? tilt : 0)}deg)` }}
      >
        <span className="sticker-emoji">{def.emoji}</span>
        {owned ? <span className="sticker-shine" /> : null}
      </span>
    </span>
  );
}

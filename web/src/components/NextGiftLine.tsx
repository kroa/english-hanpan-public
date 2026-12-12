import { motion, useReducedMotion } from 'framer-motion';
import type { NextGift } from '../lib/decor';
import { DECOR_TONE, starsLeftText } from '../lib/decorTone';
import type { GradeBand } from '../lib/grade';
import { DecorArt } from './DecorArt';
import { StarIcon } from './StarIcon';
import './NextGiftLine.css';

export interface NextGiftLineProps {
  readonly gift: NextGift | null;
  readonly stars: number;
  readonly band: GradeBand;
}

const STAR_BAR_THRESHOLD = 11;
const METER_TICKS = [20, 40, 60, 80] as const;

/**
 * Next star milestone card inside the closet sheet (docs/design/decorate.md, decorate-v2-room-grid.md 2-3절).
 * For grades 1-2: shows individual star slots when span <= 10, and switches to a 5-part ticked bar when span >= 11.
 */
export function NextGiftLine({ gift, stars, band }: NextGiftLineProps) {
  const reduceMotion = useReducedMotion() ?? false;

  if (gift === null) {
    return (
      <div className="closet-gift" data-testid="closet-gift" data-done="true">
        <span className="closet-gift-done">{DECOR_TONE[band].allCollected}</span>
      </div>
    );
  }

  const span = Math.max(1, gift.to - gift.from);
  const ratio = Math.min(1, Math.max(0, (stars - gift.from) / span));

  return (
    <div className="closet-gift" data-testid="closet-gift" data-done="false">
      <span className="closet-gift-art" aria-hidden="true">
        <DecorArt def={gift.item} className="closet-gift-img" />
      </span>
      <span className="closet-gift-body">
        <span className="closet-gift-label">{DECOR_TONE[band].nextGiftLabel}</span>
        {band === '1-2' ? (
          span < STAR_BAR_THRESHOLD ? (
            <GiftStars count={span} filled={Math.min(span, Math.max(0, stars - gift.from))} />
          ) : (
            <GiftMeter ratio={ratio} reduceMotion={reduceMotion} />
          )
        ) : (
          <>
            <span className="closet-gift-bar" aria-hidden="true">
              <motion.span
                className="closet-gift-fill"
                initial={reduceMotion ? false : { scaleX: 0 }}
                animate={{ scaleX: ratio }}
                transition={reduceMotion ? { duration: 0 } : { duration: 0.6, ease: 'easeOut' }}
              />
            </span>
            <span className="closet-gift-left" data-testid="closet-gift-left">
              {starsLeftText(gift.starsLeft)}
            </span>
          </>
        )}
      </span>
    </div>
  );
}

/** 1~2학년 (간격 <= 10): individual star shapes, one per star in the milestone span. */
function GiftStars({ count, filled }: { readonly count: number; readonly filled: number }) {
  return (
    <span
      className="closet-gift-stars"
      data-testid="closet-gift-stars"
      data-count={count}
      data-filled={filled}
      role="img"
      aria-label="다음 선물까지 별을 모으는 중"
    >
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="closet-gift-star" data-on={i < filled}>
          <StarIcon filled={i < filled} size={20} />
        </span>
      ))}
    </span>
  );
}

/** 1~2학년 (간격 >= 11): 5-part ticked progress bar without numbers. */
function GiftMeter({ ratio, reduceMotion }: { readonly ratio: number; readonly reduceMotion: boolean }) {
  return (
    <span className="closet-gift-meter" data-testid="closet-gift-meter" role="img" aria-label="다음 선물까지 별을 모으는 중">
      <span className="closet-gift-meter-star" aria-hidden="true">
        <StarIcon filled size={20} />
      </span>
      <span className="closet-gift-meter-track" aria-hidden="true">
        <motion.span
          className="closet-gift-fill"
          initial={reduceMotion ? false : { scaleX: 0 }}
          animate={{ scaleX: ratio }}
          transition={reduceMotion ? { duration: 0 } : { duration: 0.6, ease: 'easeOut' }}
        />
        {METER_TICKS.map((pct) => (
          <span key={pct} className="closet-gift-tick" style={{ left: `${String(pct)}%` }} />
        ))}
      </span>
    </span>
  );
}

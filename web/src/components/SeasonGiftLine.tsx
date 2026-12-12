import type { DecorDef } from '../data/decorSchema';
import type { SeasonDef } from '../data/seasonSchema';
import { SEASON_GIFT_DONE, seasonDaysLeftText, seasonGiftAriaLabel } from '../lib/decorTone';
import type { GradeBand } from '../lib/grade';
import type { Progress } from '../lib/learning';
import { isSeasonShown, nextSeasonGift, seasonDaysOf } from '../lib/season';
import { Icon } from './Icon';
import './SeasonGiftLine.css';

interface SeasonGiftLineProps {
  readonly season: SeasonDef;
  readonly progress: Progress;
  readonly catalog: readonly DecorDef[];
  readonly band: GradeBand;
  readonly now: Date;
}

const SNOWFLAKE_SLOTS = 5;

/**
 * Home winter gift line inside the navy card (docs/specs/decorate-v2.md 2-3, ADR 0016 2-4절).
 * Shown only while `isSeasonShown(season, now)` is true; disappears after `showUntil` with no countdown or ending notice.
 */
export function SeasonGiftLine({ season, progress, catalog, band, now }: SeasonGiftLineProps) {
  if (!isSeasonShown(season, now)) return null;
  const gift = nextSeasonGift(progress, season.id, catalog);
  if (gift === null) {
    return (
      <div className="season-gift" data-testid="season-gift-line" data-done="true">
        <span className="season-gift-icon season-gift-icon--done" aria-hidden="true">
          <Icon name="snowflake" size={20} />
        </span>
        <span className="season-gift-text">{SEASON_GIFT_DONE[band]}</span>
      </div>
    );
  }
  const required = gift.item.source.by === 'season' ? gift.item.source.days : 1;
  const have = seasonDaysOf(progress, season.id);
  const filled = Math.min(SNOWFLAKE_SLOTS, Math.max(0, Math.floor((have / Math.max(1, required)) * SNOWFLAKE_SLOTS)));

  return (
    <div className="season-gift" data-testid="season-gift-line" data-done="false">
      {band === '1-2' ? (
        <span
          className="season-gift-flakes"
          data-testid="season-gift-flakes"
          data-filled={filled}
          role="img"
          aria-label={seasonGiftAriaLabel(gift.daysLeft)}
        >
          {Array.from({ length: SNOWFLAKE_SLOTS }, (_, i) => (
            <span key={i} className={`season-gift-flake${i < filled ? ' season-gift-flake--on' : ''}`}>
              <Icon name="snowflake" size={20} />
            </span>
          ))}
        </span>
      ) : (
        <>
          <span className="season-gift-icon" aria-hidden="true">
            <Icon name="snowflake" size={20} />
          </span>
          <span className="season-gift-text">{seasonDaysLeftText(gift.daysLeft)}</span>
        </>
      )}
    </div>
  );
}
